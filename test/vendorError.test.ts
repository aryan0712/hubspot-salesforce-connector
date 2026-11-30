import axios from 'axios';
import { describe, expect, it } from 'vitest';
import { extractVendorErrorMessage, friendlyErrorMessage } from '../src/core/vendorError.js';

describe('Vendor error extraction and formatting', () => {
  it('extracts error_description from OAuth error payload', () => {
    const payload = {
      error: 'unsupported_grant_type',
      error_description: 'grant type not supported',
    };
    expect(extractVendorErrorMessage(payload)).toBe('grant type not supported');
  });

  it('extracts error code from OAuth error payload when error_description is absent', () => {
    const payload = {
      error: 'invalid_grant',
    };
    expect(extractVendorErrorMessage(payload)).toBe('invalid_grant');
  });

  it('formats OAuth endpoint failures into clear authentication messages with inferred system', () => {
    const response = {
      status: 400,
      statusText: 'Bad Request',
      headers: new axios.AxiosHeaders(),
      config: {
        headers: new axios.AxiosHeaders(),
        url: 'https://test.salesforce.com/services/oauth2/token',
      },
      data: { error: 'unsupported_grant_type', error_description: 'grant type not supported' },
    };
    const vendorError = new axios.AxiosError(
      'Request failed with status code 400',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      response,
    );

    const message = friendlyErrorMessage(vendorError);
    expect(message).toBe(
      'Authentication to Salesforce failed (grant type not supported) -- reconnect the account from the Connections tab.',
    );
  });

  it('includes field name and offending value for HubSpot field validation errors', () => {
    const response = {
      status: 400,
      statusText: 'Bad Request',
      headers: new axios.AxiosHeaders(),
      config: {
        headers: new axios.AxiosHeaders(),
        url: 'https://api.hubapi.com/crm/v3/objects/contacts/12345',
        data: JSON.stringify({
          properties: {
            migrated_00nrg0000090qx5mae: 'no',
            email: 'test@example.com',
          },
        }),
      },
      data: {
        status: 'error',
        message: 'Property values were not valid',
        errors: [
          {
            message: 'no was not one of the allowed options: [true, false]',
            context: {
              propertyName: ['migrated_00nrg0000090qx5mae'],
            },
          },
        ],
      },
    };
    const vendorError = new axios.AxiosError(
      'Request failed with status code 400',
      'ERR_BAD_REQUEST',
      response.config as never,
      undefined,
      response as never,
    );

    const message = friendlyErrorMessage(vendorError, 'HubSpot');
    expect(message).toContain('Field "migrated_00nrg0000090qx5mae" (value: "no") in HubSpot: no was not one of the allowed options: [true, false]');
  });

  it('preserves pre-enhanced connector error messages that already identify the canonical field and value', () => {
    const enhancedErr = Object.assign(
      new Error('HubSpot contacts write failed (400): Field "tdctswSMSOptoutc" (native: "migrated_00nrg0000090qx5mae") (value: "no"): no was not one of the allowed options: [true, false]'),
      {
        status: 400,
        isAxiosError: true,
      },
    );
    expect(friendlyErrorMessage(enhancedErr, 'HubSpot')).toBe(
      'HubSpot contacts write failed (400): Field "tdctswSMSOptoutc" (native: "migrated_00nrg0000090qx5mae") (value: "no"): no was not one of the allowed options: [true, false]',
    );
  });

  it('includes field name and offending value for Salesforce validation errors', () => {
    const response = {
      status: 400,
      statusText: 'Bad Request',
      headers: new axios.AxiosHeaders(),
      config: {
        headers: new axios.AxiosHeaders(),
        url: 'https://test.salesforce.com/services/data/v61.0/sobjects/Contact',
        data: JSON.stringify({
          LastName: null,
          FirstName: 'John',
        }),
      },
      data: [
        {
          message: 'Required fields are missing: [LastName]',
          errorCode: 'REQUIRED_FIELD_MISSING',
          fields: ['LastName'],
        },
      ],
    };
    const vendorError = new axios.AxiosError(
      'Request failed with status code 400',
      'ERR_BAD_REQUEST',
      response.config as never,
      undefined,
      response as never,
    );

    const message = friendlyErrorMessage(vendorError, 'Salesforce');
    expect(message).toContain('Field "LastName" (value: null) in Salesforce: Required fields are missing: [LastName]');
  });
});

