import { describe, expect, it } from 'vitest';
import { cleanSalesforcePayload } from '../src/connectors/salesforce/salesforceConnector.js';
import { sanitizeHubSpotProperties } from '../src/connectors/hubspot/hubspotConnector.js';

/**
 * Write-payload coercion is driven by each CRM's real field metadata; the old field-name
 * heuristics apply only when that metadata could not be loaded.
 */
describe('Salesforce write coercion', () => {
  const types = new Map([
    ['CloseDate', 'date'],
    ['Last_Synced__c', 'datetime'],
    ['Number_of_Updates__c', 'double'],
    ['Lifetime_Value__c', 'currency'],
  ]);

  it('keeps number fields numeric even when their name contains "date"/"time"', () => {
    const out = cleanSalesforcePayload({ Number_of_Updates__c: 5, Lifetime_Value__c: 1200 }, true, types);
    expect(out).toEqual({ Number_of_Updates__c: 5, Lifetime_Value__c: 1200 });
  });

  it('writes only the calendar date to a Date field', () => {
    const out = cleanSalesforcePayload(
      { CloseDate: '2026-01-15T00:00:00.000Z' },
      true,
      types,
    );
    expect(out.CloseDate).toBe('2026-01-15');
    expect(cleanSalesforcePayload({ CloseDate: Date.UTC(2026, 0, 15) }, true, types).CloseDate).toBe('2026-01-15');
  });

  it('turns epoch milliseconds into ISO for a DateTime field', () => {
    const at = Date.UTC(2026, 0, 15, 10, 30);
    expect(cleanSalesforcePayload({ Last_Synced__c: at }, true, types).Last_Synced__c).toBe(new Date(at).toISOString());
  });

  it('falls back to the name heuristic without metadata', () => {
    const at = Date.UTC(2026, 0, 15);
    expect(cleanSalesforcePayload({ Birthdate: at }, true).Birthdate).toBe(new Date(at).toISOString());
  });
});

describe('HubSpot write coercion', () => {
  const types = new Map([
    ['closedate', { type: 'datetime' }],
    ['renewal_date', { type: 'date' }],
    ['notes_text', { type: 'string' }],
    ['is_active', { type: 'bool' }],
    ['sync_enabled', { type: 'enumeration', options: ['Yes', 'No'] }],
    ['opted_in', { type: 'enumeration', options: ['true', 'false'] }],
  ]);

  it('leaves date-looking text in string properties untouched', () => {
    const out = sanitizeHubSpotProperties({ notes_text: '2026-01-15T10:00:00Z' }, types);
    expect(out.notes_text).toBe('2026-01-15T10:00:00Z');
  });

  it('sends midnight UTC for date properties and epoch ms for datetime', () => {
    const out = sanitizeHubSpotProperties(
      { renewal_date: '2026-01-15T18:45:00.000Z', closedate: '2026-01-15T18:45:00.000Z' },
      types,
    );
    expect(out.renewal_date).toBe(Date.UTC(2026, 0, 15));
    expect(out.closedate).toBe(Date.UTC(2026, 0, 15, 18, 45));
  });

  it('maps yes/no only for boolean-like properties', () => {
    const out = sanitizeHubSpotProperties({ is_active: 'Yes', opted_in: 'no', sync_enabled: 'Yes' }, types);
    expect(out.is_active).toBe('true');
    expect(out.opted_in).toBe('false');
    // A Yes/No enumeration keeps its own option values.
    expect(out.sync_enabled).toBe('Yes');
  });

  it('falls back to the name heuristics without metadata', () => {
    const out = sanitizeHubSpotProperties({ is_active: 'yes', renewal_date: '2026-01-15' });
    expect(out.is_active).toBe('true');
    expect(out.renewal_date).toBe(Date.parse('2026-01-15'));
  });
});
