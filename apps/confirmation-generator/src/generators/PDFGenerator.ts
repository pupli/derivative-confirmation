import puppeteer from 'puppeteer';
import handlebars from 'handlebars';
import path from 'path';
import fs from 'fs/promises';
import { Trade, Confirmation } from '@tcp/types';
import { logger } from '../utils/logger';
import { TemplateError, GenerationError } from '../middleware/errorHandler';

export interface PDFGenerationOptions {
  templateName?: string;
  format?: 'A4' | 'Letter';
  orientation?: 'portrait' | 'landscape';
  margin?: {
    top?: string;
    right?: string;
    bottom?: string;
    left?: string;
  };
}

export interface PDFGenerationResult {
  buffer: Buffer;
  filename: string;
  size: number;
  checksum: string;
}

export class PDFGenerator {
  private templatesPath: string;
  private browser: puppeteer.Browser | null = null;

  constructor() {
    this.templatesPath = path.join(__dirname, '../../templates/pdf');
    this.registerHelpers();
  }

  private registerHelpers(): void {
    // Register Handlebars helpers for formatting
    handlebars.registerHelper('formatDate', (date: string | Date) => {
      if (!date) return 'N/A';
      const d = new Date(date);
      return d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      });
    });

    handlebars.registerHelper('formatDateTime', (date: string | Date) => {
      if (!date) return 'N/A';
      const d = new Date(date);
      return d.toLocaleString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short',
      });
    });

    handlebars.registerHelper('formatNumber', (num: number) => {
      if (num === null || num === undefined) return 'N/A';
      return num.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 8,
      });
    });

    handlebars.registerHelper('eq', (a: any, b: any) => a === b);
    handlebars.registerHelper('ne', (a: any, b: any) => a !== b);
    handlebars.registerHelper('gt', (a: number, b: number) => a > b);
    handlebars.registerHelper('lt', (a: number, b: number) => a < b);
  }

  public async initialize(): Promise<void> {
    try {
      logger.info('Initializing PDF generator browser');
      this.browser = await puppeteer.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
        ],
      });
      logger.info('PDF generator browser initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize PDF generator browser', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw new GenerationError('Failed to initialize PDF generator', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  public async generateTradeConfirmation(
    trade: Trade,
    confirmation: Partial<Confirmation>,
    options: PDFGenerationOptions = {}
  ): Promise<PDFGenerationResult> {
    const templateName = options.templateName || 'trade-confirmation';

    logger.info('Generating PDF confirmation', {
      trade_id: trade.trade_id,
      conf_id: confirmation.conf_id,
      template: templateName,
      product_type: trade.product_type,
    });

    try {
      // Load and compile template
      const html = await this.loadAndCompileTemplate(templateName, {
        trade,
        confirmation,
        generatedAt: new Date().toISOString(),
      });

      // Generate PDF
      const buffer = await this.generatePDFFromHTML(html, options);

      // Calculate checksum
      const crypto = await import('crypto');
      const checksum = crypto.createHash('sha256').update(buffer).digest('hex');

      const filename = `trade-confirmation-${trade.trade_id}-${Date.now()}.pdf`;

      logger.info('PDF confirmation generated successfully', {
        trade_id: trade.trade_id,
        conf_id: confirmation.conf_id,
        filename,
        size: buffer.length,
        checksum,
      });

      return {
        buffer,
        filename,
        size: buffer.length,
        checksum,
      };
    } catch (error) {
      logger.error('Failed to generate PDF confirmation', {
        trade_id: trade.trade_id,
        conf_id: confirmation.conf_id,
        error: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : undefined,
      });

      if (error instanceof TemplateError || error instanceof GenerationError) {
        throw error;
      }

      throw new GenerationError('PDF generation failed', {
        trade_id: trade.trade_id,
        conf_id: confirmation.conf_id,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private async loadAndCompileTemplate(templateName: string, data: any): Promise<string> {
    try {
      const templatePath = path.join(this.templatesPath, `${templateName}.hbs`);
      const templateContent = await fs.readFile(templatePath, 'utf8');

      const template = handlebars.compile(templateContent);
      return template(data);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new TemplateError(`Template not found: ${templateName}`, {
          templateName,
          templatesPath: this.templatesPath,
        });
      }

      throw new TemplateError('Failed to compile template', {
        templateName,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private async generatePDFFromHTML(
    html: string,
    options: PDFGenerationOptions
  ): Promise<Buffer> {
    if (!this.browser) {
      throw new GenerationError('PDF generator not initialized');
    }

    const page = await this.browser.newPage();

    try {
      await page.setContent(html, {
        waitUntil: 'networkidle0',
        timeout: 30000,
      });

      const pdfOptions: puppeteer.PDFOptions = {
        format: options.format || 'A4',
        landscape: options.orientation === 'landscape',
        margin: options.margin || {
          top: '1cm',
          right: '1cm',
          bottom: '1cm',
          left: '1cm',
        },
        printBackground: true,
        preferCSSPageSize: true,
      };

      const buffer = await page.pdf(pdfOptions);
      return buffer;
    } finally {
      await page.close();
    }
  }

  public async close(): Promise<void> {
    if (this.browser) {
      logger.info('Closing PDF generator browser');
      await this.browser.close();
      this.browser = null;
    }
  }

  public async healthCheck(): Promise<{ status: 'healthy' | 'unhealthy'; message?: string }> {
    try {
      if (!this.browser) {
        return { status: 'unhealthy', message: 'Browser not initialized' };
      }

      // Test by creating a simple page
      const page = await this.browser.newPage();
      await page.setContent('<html><body><h1>Health Check</h1></body></html>');
      await page.close();

      return { status: 'healthy' };
    } catch (error) {
      return {
        status: 'unhealthy',
        message: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}