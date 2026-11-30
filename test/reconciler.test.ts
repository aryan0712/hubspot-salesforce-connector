import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { AxiosError } from 'axios';
import type { CRMConnector } from '../src/core/connector.js';
import type { CanonicalType, ChangeEvent, SystemId } from '../src/core/types.js';
import { MockConnector } from '../src/connectors/mock/mockConnector.js';
import { FileIdMapStore } from '../src/core/idMap.js';
import { Reconciler } from '../src/engine/reconciler.js';
import { MigrationEngine } from '../src/engine/migrationEngine.js';
import { createDefaultConfigContext } from '../src/core/configContext.js';

function setup() {
  const config = createDefaultConfigContext('reconciler-test');
  const sf = new MockConnector('salesforce', config);
  const hs = new MockConnector('hubspot', config);
  const connectors: Record<SystemId, CRMConnector> = { salesforce: sf, hubspot: hs };
  const idMap = new FileIdMapStore(path.join(os.tmpdir(), `idmap-test-${crypto.randomUUID()}.json`));
  const events: ChangeEvent[] = [];
  sf.onChange((e) => events.push(e));
  hs.onChange((e) => events.push(e));
  const reconciler = new Reconciler(connectors, idMap, config);
  const migration = new MigrationEngine(connectors, config, reconciler);
  return { sf, hs, idMap, reconciler, migration, events, config };
}

type Ctx = ReturnType<typeof setup>;
let ctx: Ctx;
beforeEach(async () => {
  ctx = setup();
  await ctx.idMap.init();
});

const ada = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@analytical.co', phone: '+1-111' };

describe('migration', () => {
  it('backfills Salesforce contacts into HubSpot and links them', async () => {
    const sfId = ctx.sf.seed('contact', ada);
    await ctx.migration.run({ from: 'salesforce', types: ['contact'], dryRun: false });

    const hsRecs = (await ctx.hs.list('contact')).records;
    expect(hsRecs).toHaveLength(1);
    expect(hsRecs[0]!.fields.email).toBe('ada@analytical.co');

    const link = await ctx.idMap.bySource('salesforce', sfId);
    expect(link?.ids.hubspot).toBe(hsRecs[0]!.meta.sourceId);
  });

  it('is idempotent — re-running migration does not create duplicates', async () => {
    ctx.sf.seed('contact', ada);
    await ctx.migration.run({ from: 'salesforce', types: ['contact'], dryRun: false });
    await ctx.migration.run({ from: 'salesforce', types: ['contact'], dryRun: false });
    expect((await ctx.hs.list('contact')).records).toHaveLength(1);
  });
});

describe('loop prevention', () => {
  it('suppresses echo events caused by our own writes', async () => {
    const sfId = ctx.sf.seed('contact', ada);
    ctx.events.length = 0;
    await ctx.migration.run({ from: 'salesforce', types: ['contact'], dryRun: false });

    // Migration wrote to HubSpot, which emitted "created" webhooks. Replay them.
    const echoes = ctx.events.filter((e) => e.system === 'hubspot');
    expect(echoes.length).toBeGreaterThan(0);

    const sfBefore = await ctx.sf.read('contact', sfId);
    for (const e of echoes) {
      const rec = await ctx.hs.read(e.type, e.sourceId);
      if (rec) await ctx.reconciler.reconcile(rec);
    }
    const sfAfter = await ctx.sf.read('contact', sfId);

    // No echo should have written back to Salesforce → same record count & untouched timestamp.
    expect((await ctx.sf.list('contact')).records).toHaveLength(1);
    expect(sfAfter!.meta.modifiedAt).toBe(sfBefore!.meta.modifiedAt);
  });
});

describe('real-time bidirectional sync', () => {
  it('propagates a HubSpot edit back to Salesforce', async () => {
    const sfId = ctx.sf.seed('contact', ada);
    await ctx.migration.run({ from: 'salesforce', types: ['contact'], dryRun: false });
    const hsId = (await ctx.hs.list('contact')).records[0]!.meta.sourceId;

    // User edits the phone in HubSpot.
    await ctx.hs.upsert(
      { canonicalId: '', type: 'contact', fields: { phone: '+1-999-NEW' }, meta: { source: 'hubspot', sourceId: hsId, modifiedAt: new Date().toISOString() } },
      hsId,
    );
    const edited = await ctx.hs.read('contact', hsId);
    await ctx.reconciler.reconcile(edited!);

    expect(ctx.sf.peek('contact', sfId, 'Phone')).toBe('+1-999-NEW');
  });

  it('resolves concurrent edits by last-write-wins (default strategy)', async () => {
    const sfId = ctx.sf.seed('contact', ada);
    await ctx.migration.run({ from: 'salesforce', types: ['contact'], dryRun: false });
    const hsId = (await ctx.hs.list('contact')).records[0]!.meta.sourceId;

    const now = Date.now();
    // Older edit in HubSpot, newer edit in Salesforce → Salesforce should win.
    await ctx.hs.upsert({ canonicalId: '', type: 'contact', fields: { firstName: 'Robert' }, meta: { source: 'hubspot', sourceId: hsId, modifiedAt: new Date(now).toISOString() } }, hsId);
    ctx.hs.setModifiedAt('contact', hsId, new Date(now).toISOString());
    await ctx.sf.upsert({ canonicalId: '', type: 'contact', fields: { firstName: 'Bob' }, meta: { source: 'salesforce', sourceId: sfId, modifiedAt: new Date(now + 5000).toISOString() } }, sfId);
    ctx.sf.setModifiedAt('contact', sfId, new Date(now + 5000).toISOString());

    const sfEdited = await ctx.sf.read('contact', sfId);
    await ctx.reconciler.reconcile(sfEdited!);

    expect(ctx.hs.peek('contact', hsId, 'firstname')).toBe('Bob');
  });
});

describe('self-healing a stale link on a natural-key conflict', () => {
  function fakeDuplicateValueError(nativeField: string, value: string, thisId: string, ownerId: string): AxiosError {
    const err = new AxiosError('Request failed with status code 400');
    err.response = {
      status: 400,
      statusText: 'Bad Request',
      headers: {},
      config: {} as never,
      data: {
        message: `Cannot set PropertyValueCoordinates{portalId=1, objectTypeId=ObjectTypeId{legacyObjectType=CONTACT}, propertyName=${nativeField}, value=${value}} on ${thisId}. ${ownerId} already has that value.`,
      },
    };
    return err;
  }

  it('re-links to the record that already owns the natural-key value instead of failing', async () => {
    const sfId = ctx.sf.seed('contact', ada);
    const correctHsId = ctx.hs.seed('contact', ada);
    const staleHsId = ctx.hs.seed('contact', { firstName: 'Placeholder', email: 'placeholder@example.com' });
    // The stale record is older than the source edit, so last-write-wins deterministically
    // keeps the Salesforce values (seeding in the same millisecond made this order-dependent).
    ctx.hs.setModifiedAt('contact', staleHsId, '2020-01-01T00:00:00.000Z');

    // Simulate a link that's gone stale: this canonical record points at a HubSpot contact
    // that is NOT the one that actually owns ada's email.
    await ctx.idMap.upsertLink({
      canonicalId: crypto.randomUUID(),
      type: 'contact',
      ids: { salesforce: sfId, hubspot: staleHsId },
      hashes: {},
      modifiedAt: {},
      naturalKeys: [],
      updatedAt: new Date().toISOString(),
    });

    const originalWrite = ctx.hs.write.bind(ctx.hs);
    let failOnce = true;
    ctx.hs.write = async (type, payload, targetId, options) => {
      if (failOnce && targetId === staleHsId) {
        failOnce = false;
        throw fakeDuplicateValueError('email', ada.email, staleHsId, correctHsId);
      }
      return originalWrite(type, payload, targetId, options);
    };

    const sfRecord = await ctx.sf.read('contact', sfId);
    await ctx.reconciler.reconcile(sfRecord!);

    const link = await ctx.idMap.bySource('salesforce', sfId);
    expect(link?.ids.hubspot).toBe(correctHsId);
    expect(ctx.hs.peek('contact', correctHsId, 'firstname')).toBe('Ada');
    // The stale record it was previously (wrongly) pointing at is untouched.
    expect(ctx.hs.peek('contact', staleHsId, 'firstname')).toBe('Placeholder');
  });

  it('does not self-heal a conflict on a field that is not the configured natural key', async () => {
    // The source differs from the matched destination, so a real update is attempted (an
    // identical record needs no write at all and would never reach the vendor).
    const sfId = ctx.sf.seed('contact', { ...ada, title: 'Mathematician' });
    const hsId = ctx.hs.seed('contact', ada);
    ctx.hs.setModifiedAt('contact', hsId, '2020-01-01T00:00:00.000Z');

    const originalWrite = ctx.hs.write.bind(ctx.hs);
    ctx.hs.write = async (type, payload, targetId, options) => {
      if (targetId === hsId) {
        throw fakeDuplicateValueError('phone', '+1-111', hsId, 'some-other-id');
      }
      return originalWrite(type, payload, targetId, options);
    };

    const sfRecord = await ctx.sf.read('contact', sfId);
    await expect(ctx.reconciler.reconcile(sfRecord!)).rejects.toThrow();
  });
});

describe('required-field validation before writing', () => {
  it('rejects with a clear MissingRequiredFieldError instead of calling upsert', async () => {
    const sfId = ctx.sf.seed('contact', {
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@analytical.co',
      // phone deliberately omitted -- the field HubSpot will report as required.
    });
    const originalDescribe = ctx.hs.describe.bind(ctx.hs);
    ctx.hs.describe = async (type) => {
      const fields = await originalDescribe(type);
      return fields.map((field) => (field.name === 'phone' ? { ...field, required: true } : field));
    };
    let writeCalled = false;
    const originalWrite = ctx.hs.write.bind(ctx.hs);
    ctx.hs.write = (type, payload, targetId, options) => {
      writeCalled = true;
      return originalWrite(type, payload, targetId, options);
    };

    const sfRecord = await ctx.sf.read('contact', sfId);
    await expect(ctx.reconciler.reconcile(sfRecord!)).rejects.toThrow(/missing required value/i);
    expect(writeCalled).toBe(false);
  });

  it('does not flag a required field that has no mapping at all (a config issue, not a per-record one)', async () => {
    const sfId = ctx.sf.seed('contact', { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@analytical.co' });
    const originalDescribe = ctx.hs.describe.bind(ctx.hs);
    ctx.hs.describe = async (type) => {
      const fields = await originalDescribe(type);
      // "unmapped_required_field" has no FieldRule at all -- must not block the sync.
      return [...fields, { name: 'unmapped_required_field', label: 'Unmapped', type: 'string', required: true }];
    };

    const sfRecord = await ctx.sf.read('contact', sfId);
    await expect(ctx.reconciler.reconcile(sfRecord!)).resolves.toBeUndefined();
    expect((await ctx.hs.list('contact')).records).toHaveLength(1);
  });
});

describe('Org -> Object -> Field level conflict resolution hierarchy', () => {
  it('respects org default, object override, and field-level override', async () => {
    const config = createDefaultConfigContext('hierarchy-test');
    const sf = new MockConnector('salesforce', config);
    const hs = new MockConnector('hubspot', config);
    const connectors: Record<SystemId, CRMConnector> = { salesforce: sf, hubspot: hs };
    const idMap = new FileIdMapStore(path.join(os.tmpdir(), `idmap-test-${crypto.randomUUID()}.json`));
    await idMap.init();

    // Org SOT = salesforce, but Company Object SOT = hubspot
    const reconciler = new Reconciler(connectors, idMap, config, {
      conflictOptions: (type?: CanonicalType) => {
        if (type === 'company') {
          return { strategy: 'source-of-truth', sourceOfTruth: 'hubspot' };
        }
        return { strategy: 'source-of-truth', sourceOfTruth: 'salesforce' };
      },
    });

    config.configureFieldRules('salesforce', 'company', [
      { canonical: 'name', native: 'Name' },
      { canonical: 'domain', native: 'Website' },
      { canonical: 'phone', native: 'Phone', sourceOfTruth: 'salesforce' },
    ]);
    config.configureFieldRules('hubspot', 'company', [
      { canonical: 'name', native: 'name' },
      { canonical: 'domain', native: 'domain' },
      { canonical: 'phone', native: 'phone', sourceOfTruth: 'salesforce' },
    ]);

    const sfId = sf.seed('company', { name: 'SF Corp', domain: 'sf.com', phone: '+1-SF-PHONE' });
    const hsId = hs.seed('company', { name: 'HS Corp', domain: 'hs.com', phone: '+1-HS-PHONE' });
    await idMap.upsertLink({
      canonicalId: crypto.randomUUID(),
      type: 'company',
      ids: { salesforce: sfId, hubspot: hsId },
      hashes: {},
      modifiedAt: {},
      naturalKeys: [],
      updatedAt: new Date().toISOString(),
    });

    const sfRecord = await sf.read('company', sfId);
    await reconciler.reconcile(sfRecord!);

    const finalSf = await sf.read('company', sfId);
    const finalHs = await hs.read('company', hsId);

    // Name comes from HubSpot (object-level SOT)
    expect(finalSf!.fields.name).toBe('HS Corp');
    expect(finalHs!.fields.name).toBe('HS Corp');
    // Phone comes from Salesforce (field-level override)
    expect(finalSf!.fields.phone).toBe('+1-SF-PHONE');
    expect(finalHs!.fields.phone).toBe('+1-SF-PHONE');
  });

  it('emits a custom event when a record is synced to HubSpot', async () => {
    const config = createDefaultConfigContext('reconciler-events-test');
    const sf = new MockConnector('salesforce', config);
    const hs = new MockConnector('hubspot', config);
    const connectors: Record<SystemId, CRMConnector> = { salesforce: sf, hubspot: hs };
    const idMap = new FileIdMapStore(path.join(os.tmpdir(), `idmap-events-${crypto.randomUUID()}.json`));
    await idMap.init();

    const reconciler = new Reconciler(connectors, idMap, config, {
      hubspotCustomEventId: (type) => type === 'contact' ? 'pe246451036_contact_crm_sync' : undefined,
    });

    const sfId = sf.seed('contact', ada);
    const sfRecord = (await sf.read('contact', sfId))!;
    await reconciler.reconcile(sfRecord);

    expect(hs.customEventsSent).toHaveLength(1);
    expect(hs.customEventsSent[0]!.eventName).toBe('pe246451036_contact_crm_sync');
    expect(hs.customEventsSent[0]!.properties?.operation).toBe('Created');
    expect(hs.customEventsSent[0]!.properties?.sync_status).toBe('Success');
    expect(hs.customEventsSent[0]!.properties?.source_id).toBe(sfId);
    expect(hs.customEventsSent[0]!.properties?.updated_fields).toContain('firstName');
    expect(hs.customEventsSent[0]!.properties?.summary).toContain('Created');
  });

  it('excludes system modification, formula, and derivative fields from custom timeline events', async () => {
    const config = createDefaultConfigContext('timeline-event-filter-test');
    config.configureFieldRules('salesforce', 'company', [
      { canonical: 'name', native: 'Name' },
      { canonical: 'phone', native: 'Phone' },
      { canonical: 'SystemModstamp', native: 'SystemModstamp' },
      { canonical: 'LastViewedDate', native: 'LastViewedDate' },
      { canonical: 'CreatedDate', native: 'CreatedDate' },
      { canonical: 'gaconnectorTimeSpentonWebsiteformulc', native: 'gaconnectorTimeSpentonWebsiteformulc' },
      { canonical: 'RPExpireDatec', native: 'RPExpireDatec' },
      { canonical: 'companyFormula', native: 'FormulaField', readOnly: true },
    ]);
    config.configureFieldRules('hubspot', 'company', [
      { canonical: 'name', native: 'name' },
      { canonical: 'phone', native: 'phone' },
      { canonical: 'SystemModstamp', native: 'migrated_systemmodstamp' },
      { canonical: 'LastViewedDate', native: 'migrated_lastvieweddate' },
      { canonical: 'CreatedDate', native: 'migrated_createddate' },
      { canonical: 'gaconnectorTimeSpentonWebsiteformulc', native: 'gaconnector_time_spent_on_website__c' },
      { canonical: 'RPExpireDatec', native: 'migrated_rpexpiredate' },
      { canonical: 'companyFormula', native: 'formula_val', readOnly: true },
    ]);

    const sf = new MockConnector('salesforce', config);
    const hs = new MockConnector('hubspot', config);
    const connectors: Record<SystemId, CRMConnector> = { salesforce: sf, hubspot: hs };
    const idMap = new FileIdMapStore(path.join(os.tmpdir(), `idmap-events-filter-${crypto.randomUUID()}.json`));
    await idMap.init();

    const reconciler = new Reconciler(connectors, idMap, config, {
      hubspotCustomEventId: (type) => (type === 'company' ? 'pe246451036_company_crm_sync' : undefined),
    });

    // 1. Initial create
    const sfId = sf.seed('company', {
      name: 'Acme Corp',
      phone: '111-222',
      SystemModstamp: '2026-10-23T10:00:00Z',
      LastViewedDate: '2026-10-23T10:00:00Z',
      CreatedDate: '2026-09-01T10:00:00Z',
      gaconnectorTimeSpentonWebsiteformulc: '0:0',
      RPExpireDatec: '2036-10-23',
      companyFormula: 'ComputedValue',
    });
    const sfRecord1 = (await sf.read('company', sfId))!;
    await reconciler.reconcile(sfRecord1);

    expect(hs.customEventsSent).toHaveLength(1);
    const createdEvent = hs.customEventsSent[0]!;
    expect(createdEvent.properties?.operation).toBe('Created');
    const createdFields = String(createdEvent.properties?.fields_updated ?? '');
    expect(createdFields).toContain('name');
    expect(createdFields).toContain('phone');
    expect(createdFields).not.toContain('SystemModstamp');
    expect(createdFields).not.toContain('LastViewedDate');
    expect(createdFields).not.toContain('CreatedDate');
    expect(createdFields).not.toContain('gaconnectorTimeSpentonWebsiteformulc');
    expect(createdFields).not.toContain('RPExpireDatec');
    expect(createdFields).not.toContain('companyFormula');

    // 2. User updates 2 fields: Name and Phone. Salesforce also updates SystemModstamp, LastViewedDate, and formulas.
    sf.seed('company', {
      name: 'Acme Corporation',
      phone: '333-444',
      SystemModstamp: '2026-10-23T11:00:00Z',
      LastViewedDate: '2026-10-23T11:00:00Z',
      CreatedDate: '2026-09-01T10:00:00Z',
      gaconnectorTimeSpentonWebsiteformulc: '1:30',
      RPExpireDatec: '2036-10-24',
      companyFormula: 'ComputedValue2',
    }, sfId);
    const sfRecord2 = (await sf.read('company', sfId))!;
    await reconciler.reconcile(sfRecord2);

    expect(hs.customEventsSent).toHaveLength(2);
    const updatedEvent = hs.customEventsSent[1]!;
    expect(updatedEvent.properties?.operation).toBe('Updated');
    const updatedFields = String(updatedEvent.properties?.fields_updated ?? '');
    // Exactly the 2 fields the user updated:
    expect(updatedFields).toBe('name, phone');
    expect(updatedEvent.properties?.field_count).toBe('2');
    expect(updatedFields).not.toContain('SystemModstamp');
    expect(updatedFields).not.toContain('LastViewedDate');
    expect(updatedFields).not.toContain('CreatedDate');
    expect(updatedFields).not.toContain('gaconnectorTimeSpentonWebsiteformulc');
    expect(updatedFields).not.toContain('RPExpireDatec');
  });

  it('self-heals and updates existing record when a write collides on unique migrated_record_id', async () => {
    const config = createDefaultConfigContext('reconciler-self-heal-test');
    config.configureFieldRules('salesforce', 'company', [
      { canonical: 'name', native: 'Name' },
      { canonical: 'migrated_record_id', native: 'Id' },
    ]);
    config.configureFieldRules('hubspot', 'company', [
      { canonical: 'name', native: 'name' },
      { canonical: 'migrated_record_id', native: 'migrated_record_id' },
    ]);

    const sf = new MockConnector('salesforce', config);
    const hs = new MockConnector('hubspot', config);
    const connectors: Record<SystemId, CRMConnector> = { salesforce: sf, hubspot: hs };
    const idMap = new FileIdMapStore(path.join(os.tmpdir(), `idmap-heal-${crypto.randomUUID()}.json`));
    await idMap.init();

    const reconciler = new Reconciler(connectors, idMap, config);
    const sfId = sf.seed('company', { name: 'Acme Corp', migrated_record_id: '001E100001PQLpwIAH' });

    // Seed existing company in HubSpot with id '335979968208'
    hs.seed('company', { name: 'Acme Corp Old' }, '335979968208');

    // Make initial write without targetId fail with HubSpot duplicate collision error
    const originalWrite = hs.write.bind(hs);
    let attempts = 0;
    hs.write = async (type, payload, targetId, options) => {
      attempts++;
      if (!targetId) {
        const err = new AxiosError(
          'Request failed with status code 400',
          'ERR_BAD_REQUEST',
          undefined,
          undefined,
          {
            status: 400,
            statusText: 'Bad Request',
            headers: {},
            config: {} as any,
            data: {
              message: 'Cannot set PropertyValueCoordinates{propertyName=migrated_record_id, value=001E100001PQLpwIAH} on 0. 335979968208 already has that value.',
            },
          },
        );
        throw err;
      }
      return originalWrite(type, payload, targetId, options);
    };

    const sfRecord = (await sf.read('company', sfId))!;
    await reconciler.reconcile(sfRecord);

    expect(attempts).toBe(2); // First failed, second retried on 335979968208
    const link = await idMap.bySource('salesforce', sfId);
    expect(link?.ids.hubspot).toBe('335979968208');

    const updatedHs = await hs.read('company', '335979968208');
    expect(updatedHs?.fields.name).toBe('Acme Corp');
  });
});


describe('cross-vendor value representations (no ping-pong)', () => {
  /** Models HubSpot's API: every property comes back as a string, dates as midnight-UTC datetimes. */
  class StringlyHubSpot extends MockConnector {
    override async read(type: CanonicalType, sourceId: string) {
      const record = await super.read(type, sourceId);
      if (!record) return record;
      const fields: typeof record.fields = {};
      for (const [field, value] of Object.entries(record.fields)) {
        if (typeof value === 'number' || typeof value === 'boolean') fields[field] = String(value);
        else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) fields[field] = `${value}T00:00:00Z`;
        else fields[field] = value;
      }
      return { ...record, fields };
    }
  }

  it('settles after one round trip instead of writing back and forth forever', async () => {
    const config = createDefaultConfigContext('stringly-test');
    const sf = new MockConnector('salesforce', config);
    const hs = new StringlyHubSpot('hubspot', config);
    const idMap = new FileIdMapStore(path.join(os.tmpdir(), `idmap-test-${crypto.randomUUID()}.json`));
    await idMap.init();
    const reconciler = new Reconciler({ salesforce: sf, hubspot: hs }, idMap, config);
    const writes: SystemId[] = [];
    for (const connector of [sf, hs]) {
      const original = connector.write.bind(connector);
      connector.write = async (...args: Parameters<typeof original>) => {
        writes.push(connector.system);
        return original(...args);
      };
    }

    const sfId = sf.seed('deal', { name: 'Big deal', amount: 5000, closeDate: '2026-01-15', stage: 'prospecting' });
    await reconciler.reconcile((await sf.read('deal', sfId))!);
    expect(writes).toEqual(['hubspot']);
    const hsId = (await idMap.bySource('salesforce', sfId))!.ids.hubspot!;
    const sfBefore = await sf.read('deal', sfId);

    // HubSpot's webhook for our own write, then later polls of both sides.
    for (let round = 0; round < 3; round++) {
      await reconciler.reconcile((await hs.read('deal', hsId))!);
      await reconciler.reconcile((await sf.read('deal', sfId))!);
    }

    expect(writes).toEqual(['hubspot']);
    expect((await sf.read('deal', sfId))!.meta.modifiedAt).toBe(sfBefore!.meta.modifiedAt);
  });

  it('treats equivalent representations as equal but real changes as changes', async () => {
    const { sameValue } = await import('../src/engine/reconciler.js');
    expect(sameValue(5000, '5000')).toBe(true);
    expect(sameValue(true, 'true')).toBe(true);
    expect(sameValue('2026-01-15', '2026-01-15T00:00:00Z')).toBe(true);
    expect(sameValue('2026-01-15T10:00:00.000+0000', '2026-01-15T10:00:00Z')).toBe(true);
    expect(sameValue(null, '')).toBe(true);
    expect(sameValue(5000, '5001')).toBe(false);
    expect(sameValue('0123', '123')).toBe(false);
    expect(sameValue('2026-01-15', '2026-01-15T05:00:00Z')).toBe(false);
    expect(sameValue(0, null)).toBe(false);
  });
});
