import { ConfirmationService, GenerationResult } from '../services/ConfirmationService';
import { DatabaseService } from '../services/DatabaseService';
import { PDFGenerator } from '../generators/PDFGenerator';
import { Trade, CreateConfirmationRequest, ConfirmationChannel, ConfirmationFormat } from '@tcp/types';

// Mock dependencies
jest.mock('../services/DatabaseService');
jest.mock('../generators/PDFGenerator');
jest.mock('fs/promises');

describe('ConfirmationService', () => {
  let confirmationService: ConfirmationService;
  let mockDb: jest.Mocked<DatabaseService>;
  let mockPdfGenerator: jest.Mocked<PDFGenerator>;

  const mockTrade: Trade = {
    trade_id: 'TRADE123',
    source_id: 'source-123',
    source_message_id: 'msg-123',
    deal_id: 'deal-123',
    product_type: 'IRSwap',
    direction: 'Buy',
    quantity: 1000000,
    notional: 1000000,
    price: 1.5,
    currency: 'USD',
    trade_date: new Date('2024-01-15'),
    value_date: new Date('2024-01-17'),
    parties: {
      counterparty_lei: '5493000IBP32UQZ0KL24',
      counterparty_name: 'Test Counterparty',
      executing_party_lei: '5493000IBP32UQZ0KL25',
    },
    accounts: {
      client_account: 'ACC123',
      house_account: 'HOUSE456',
    },
    venue: 'NYSE',
    execution_timestamps: {
      executed_at: new Date('2024-01-15T10:30:00Z'),
      received_at: new Date('2024-01-15T10:25:00Z'),
      processed_at: new Date('2024-01-15T10:35:00Z'),
    },
    trader: 'john.doe',
    booking_system: 'SYSTEM1',
    instrument: {
      isin: 'US1234567890',
      symbol: 'TEST',
      description: 'Test Instrument',
    },
    status: 'Confirmed',
    version: 1,
    created_at: new Date('2024-01-15T10:00:00Z'),
    updated_at: new Date('2024-01-15T10:30:00Z'),
  };

  const mockCreateRequest: CreateConfirmationRequest = {
    channel: 'Email' as ConfirmationChannel,
    format: 'PDF' as ConfirmationFormat,
    recipient: {
      client_id: 'CLIENT123',
      contact_info: {
        email: 'test@example.com',
      },
      preferences: {
        preferred_channel: 'Email' as ConfirmationChannel,
        backup_channel: 'Portal' as ConfirmationChannel,
      },
    },
    template_id: 'irswap_pdf_template',
    sla_deadline: new Date('2024-01-15T21:00:00Z'),
    metadata: {
      correlation_id: 'corr-123',
      business_date: new Date('2024-01-15'),
      regulatory_flags: ['EMIR', 'MiFID_II'],
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();

    // Setup database mock
    mockDb = {
      getInstance: jest.fn().mockReturnThis(),
      beginTransaction: jest.fn(),
      commit: jest.fn(),
      rollback: jest.fn(),
      get: jest.fn(),
      query: jest.fn(),
      run: jest.fn(),
    } as any;

    (DatabaseService.getInstance as jest.Mock).mockReturnValue(mockDb);

    // Setup PDF generator mock
    mockPdfGenerator = {
      initialize: jest.fn(),
      generateTradeConfirmation: jest.fn(),
      healthCheck: jest.fn(),
      close: jest.fn(),
    } as any;

    (PDFGenerator as jest.MockedClass<typeof PDFGenerator>).mockImplementation(() => mockPdfGenerator);

    confirmationService = new ConfirmationService();
  });

  describe('initialize', () => {
    it('should initialize PDF generator and create artifacts directory', async () => {
      const fs = require('fs/promises');
      fs.access = jest.fn().mockRejectedValue(new Error('Directory not found'));
      fs.mkdir = jest.fn();

      await confirmationService.initialize();

      expect(mockPdfGenerator.initialize).toHaveBeenCalled();
      expect(fs.mkdir).toHaveBeenCalled();
    });

    it('should not create artifacts directory if it already exists', async () => {
      const fs = require('fs/promises');
      fs.access = jest.fn().mockResolvedValue(undefined);
      fs.mkdir = jest.fn();

      await confirmationService.initialize();

      expect(mockPdfGenerator.initialize).toHaveBeenCalled();
      expect(fs.mkdir).not.toHaveBeenCalled();
    });
  });

  describe('createConfirmation', () => {
    beforeEach(() => {
      mockDb.get.mockResolvedValue({
        trade_id: 'TRADE123',
        source_id: 'source-123',
        product_type: 'IRSwap',
        direction: 'Buy',
        quantity: 1000000,
        price: 1.5,
        currency: 'USD',
        trade_date: '2024-01-15',
        value_date: '2024-01-17',
        counterparty_lei: '5493000IBP32UQZ0KL24',
        counterparty_name: 'Test Counterparty',
        executing_party_lei: '5493000IBP32UQZ0KL25',
        client_account: 'ACC123',
        house_account: 'HOUSE456',
        venue: 'NYSE',
        executed_at: '2024-01-15T10:30:00Z',
        received_at: '2024-01-15T10:25:00Z',
        processed_at: '2024-01-15T10:35:00Z',
        trader: 'john.doe',
        booking_system: 'SYSTEM1',
        isin: 'US1234567890',
        symbol: 'TEST',
        instrument_description: 'Test Instrument',
        status: 'Confirmed',
        version: 1,
        created_at: '2024-01-15T10:00:00Z',
        updated_at: '2024-01-15T10:30:00Z',
      });

      mockPdfGenerator.generateTradeConfirmation.mockResolvedValue({
        filename: 'confirmation-123.pdf',
        buffer: Buffer.from('pdf content'),
        checksum: 'abc123',
        metadata: { pages: 1 },
      });

      const fs = require('fs/promises');
      fs.writeFile = jest.fn();
    });

    it('should create a PDF confirmation successfully', async () => {
      const result = await confirmationService.createConfirmation(
        'TRADE123',
        mockCreateRequest,
        'TEST_SYSTEM'
      );

      expect(result.confirmation).toBeDefined();
      expect(result.confirmation.trade_id).toBe('TRADE123');
      expect(result.confirmation.channel).toBe('Email');
      expect(result.confirmation.format).toBe('PDF');
      expect(result.artifacts.pdf).toBeDefined();
      expect(mockDb.beginTransaction).toHaveBeenCalled();
      expect(mockDb.commit).toHaveBeenCalled();
      expect(mockDb.run).toHaveBeenCalled();
    });

    it('should create an XML confirmation successfully', async () => {
      const xmlRequest = {
        ...mockCreateRequest,
        format: 'XML' as ConfirmationFormat,
      };

      const result = await confirmationService.createConfirmation(
        'TRADE123',
        xmlRequest,
        'TEST_SYSTEM'
      );

      expect(result.confirmation.format).toBe('XML');
      expect(result.artifacts.xml).toBeDefined();
      expect(result.artifacts.xml).toContain('<?xml version="1.0"');
      expect(result.artifacts.xml).toContain('<TradeConfirmation>');
    });

    it('should throw ValidationError for non-existent trade', async () => {
      mockDb.get.mockResolvedValue(null);

      await expect(
        confirmationService.createConfirmation('NONEXISTENT', mockCreateRequest)
      ).rejects.toThrow('Trade not found: NONEXISTENT');
    });

    it('should rollback transaction on error', async () => {
      mockPdfGenerator.generateTradeConfirmation.mockRejectedValue(
        new Error('PDF generation failed')
      );

      await expect(
        confirmationService.createConfirmation('TRADE123', mockCreateRequest)
      ).rejects.toThrow('PDF generation failed');

      expect(mockDb.rollback).toHaveBeenCalled();
    });

    it('should determine regulatory flags based on currency', async () => {
      const requestWithoutMetadata = {
        ...mockCreateRequest,
        metadata: undefined, // Let service determine flags
      };

      const result = await confirmationService.createConfirmation(
        'TRADE123',
        requestWithoutMetadata
      );

      // USD currency should include CFTC flag
      expect(result.confirmation.metadata?.regulatory_flags).toContain('CFTC');
    });

    it('should calculate SLA deadline for same day if trade date is today', async () => {
      const today = new Date();
      const todayString = today.toISOString().split('T')[0];

      // Setup fresh mock for this test
      mockDb.get.mockResolvedValueOnce({
        trade_id: 'TRADE123',
        source_id: 'source-123',
        product_type: 'IRSwap',
        direction: 'Buy',
        quantity: 1000000,
        price: 1.5,
        currency: 'USD',
        trade_date: todayString,
        value_date: '2024-01-17',
        counterparty_lei: '5493000IBP32UQZ0KL24',
        counterparty_name: 'Test Counterparty',
        executing_party_lei: '5493000IBP32UQZ0KL25',
        client_account: 'ACC123',
        house_account: 'HOUSE456',
        venue: 'NYSE',
        executed_at: '2024-01-15T10:30:00Z',
        received_at: '2024-01-15T10:25:00Z',
        processed_at: '2024-01-15T10:35:00Z',
        trader: 'john.doe',
        booking_system: 'SYSTEM1',
        isin: 'US1234567890',
        symbol: 'TEST',
        instrument_description: 'Test Instrument',
        status: 'Confirmed',
        version: 1,
        created_at: '2024-01-15T10:00:00Z',
        updated_at: '2024-01-15T10:30:00Z',
      });

      const result = await confirmationService.createConfirmation(
        'TRADE123',
        { ...mockCreateRequest, sla_deadline: undefined }
      );

      const deadline = result.confirmation.sla?.deadline;
      expect(deadline?.getHours()).toBe(21);
      expect(deadline?.getMinutes()).toBe(0);
    });
  });

  describe('findConfirmationById', () => {
    it('should return confirmation when found', async () => {
      const mockRow = {
        conf_id: 'CONF123',
        trade_id: 'TRADE123',
        version: 1,
        channel: 'Email',
        format: 'PDF',
        payload_uri: '/artifacts/test.pdf',
        payload_hash: 'hash123',
        template_id: 'template1',
        client_id: 'CLIENT123',
        contact_email: 'test@example.com',
        preferred_channel: 'Email',
        backup_channel: 'Portal',
        delivery_status: 'Pending',
        delivery_attempts: 0,
        generated_at: '2024-01-15T10:00:00Z',
        sla_deadline: '2024-01-15T21:00:00Z',
        reminder_sent: false,
        escalated: false,
        correlation_id: 'corr-123',
        business_date: '2024-01-15',
        regulatory_flags: '["EMIR","MiFID_II"]',
        created_at: '2024-01-15T10:00:00Z',
        updated_at: '2024-01-15T10:00:00Z',
      };

      mockDb.get.mockResolvedValue(mockRow);

      const result = await confirmationService.findConfirmationById('CONF123');

      expect(result).toBeDefined();
      expect(result?.conf_id).toBe('CONF123');
      expect(result?.trade_id).toBe('TRADE123');
      expect(result?.metadata?.regulatory_flags).toEqual(['EMIR', 'MiFID_II']);
    });

    it('should return null when confirmation not found', async () => {
      mockDb.get.mockResolvedValue(null);

      const result = await confirmationService.findConfirmationById('NONEXISTENT');

      expect(result).toBeNull();
    });
  });

  describe('findConfirmationsByTradeId', () => {
    it('should return array of confirmations for trade', async () => {
      const mockRows = [
        {
          conf_id: 'CONF123',
          trade_id: 'TRADE123',
          version: 1,
          channel: 'Email',
          format: 'PDF',
          payload_uri: '/artifacts/test.pdf',
          delivery_status: 'Delivered',
          created_at: '2024-01-15T10:00:00Z',
          updated_at: '2024-01-15T10:00:00Z',
        },
        {
          conf_id: 'CONF124',
          trade_id: 'TRADE123',
          version: 2,
          channel: 'Portal',
          format: 'XML',
          payload_uri: '/artifacts/test.xml',
          delivery_status: 'Pending',
          created_at: '2024-01-15T11:00:00Z',
          updated_at: '2024-01-15T11:00:00Z',
        },
      ];

      mockDb.query.mockResolvedValue(mockRows);

      const result = await confirmationService.findConfirmationsByTradeId('TRADE123');

      expect(result).toHaveLength(2);
      expect(result[0].conf_id).toBe('CONF123');
      expect(result[1].conf_id).toBe('CONF124');
    });
  });

  describe('updateDeliveryStatus', () => {
    it('should update delivery status to Delivered', async () => {
      const deliveryTime = new Date('2024-01-15T12:00:00Z');

      await confirmationService.updateDeliveryStatus(
        'CONF123',
        'Delivered',
        deliveryTime
      );

      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE confirmations'),
        expect.arrayContaining(['Delivered', deliveryTime.toISOString(), 'CONF123'])
      );
    });

    it('should update delivery status to Failed with error message', async () => {
      const failureTime = new Date('2024-01-15T12:00:00Z');

      await confirmationService.updateDeliveryStatus(
        'CONF123',
        'Failed',
        failureTime,
        'Network timeout'
      );

      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE confirmations'),
        expect.arrayContaining(['Failed', failureTime.toISOString(), 'CONF123'])
      );
    });
  });

  describe('healthCheck', () => {
    it('should return healthy status when all checks pass', async () => {
      mockPdfGenerator.healthCheck.mockResolvedValue({ status: 'healthy' });

      const fs = require('fs/promises');
      fs.access = jest.fn().mockResolvedValue(undefined);

      const result = await confirmationService.healthCheck();

      expect(result.status).toBe('healthy');
      expect(result.checks.pdf_generator.status).toBe('healthy');
      expect(result.checks.artifacts_directory.status).toBe('healthy');
    });

    it('should return unhealthy status when PDF generator fails', async () => {
      mockPdfGenerator.healthCheck.mockResolvedValue({ status: 'unhealthy' });

      const fs = require('fs/promises');
      fs.access = jest.fn().mockResolvedValue(undefined);

      const result = await confirmationService.healthCheck();

      expect(result.status).toBe('unhealthy');
      expect(result.checks.pdf_generator.status).toBe('unhealthy');
    });

    it('should return unhealthy status when artifacts directory is not accessible', async () => {
      mockPdfGenerator.healthCheck.mockResolvedValue({ status: 'healthy' });

      const fs = require('fs/promises');
      fs.access = jest.fn().mockRejectedValue(new Error('Directory not found'));

      const result = await confirmationService.healthCheck();

      expect(result.status).toBe('unhealthy');
      expect(result.checks.artifacts_directory.status).toBe('unhealthy');
    });
  });

  describe('close', () => {
    it('should close PDF generator', async () => {
      await confirmationService.close();

      expect(mockPdfGenerator.close).toHaveBeenCalled();
    });
  });
});