import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { RecordScanInput } from '../../application/use-cases/scan.service.js';
import { Errors } from '../../domain/errors.js';
import { principalOf } from '../plugins/auth.js';
import { presentScan } from '../presenters/index.js';
import { dateTimeInput, errorResponses, idParams, optionalRangeQuery, pageOf, pageQuery } from '../schemas/common.js';
import { checklistItemDto, scanDto, syncResultDto } from '../schemas/dto.js';
import type { RouteDeps } from './types.js';

const scanBody = z.object({
  scanId: z.uuid(),
  qr: z.string().trim().min(10).max(120),
  scannedAt: dateTimeInput,
  checklist: z.array(checklistItemDto.extend({ label: z.string().trim().min(1).max(60) })).max(20).default([]),
  note: z.string().trim().max(500).nullable().default(null),
});

const toInput = (b: z.infer<typeof scanBody>, source: RecordScanInput['source']): RecordScanInput => ({
  scanId: b.scanId,
  qr: b.qr,
  scannedAt: b.scannedAt,
  checklist: b.checklist,
  note: b.note,
  source,
});

export const scanRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { services }) => {
  app.post(
    '/scans',
    {
      onRequest: [app.authenticate],
      schema: { body: scanBody, response: { 200: scanDto, 201: scanDto, ...errorResponses } },
    },
    async (request, reply) => {
      const { scan, created } = await services.scans.record(principalOf(request), toInput(request.body, 'online'));
      // 201 the first time, 200 for an idempotent retry of the same scan_id.
      return reply.status(created ? 201 : 200).send(presentScan(await services.scans.withPhotoUrl(scan)));
    },
  );

  app.post(
    '/scans/sync',
    {
      onRequest: [app.authenticate],
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        body: z.object({ scans: z.array(scanBody).min(1).max(100) }),
        response: { 200: z.object({ results: z.array(syncResultDto) }), ...errorResponses },
      },
    },
    async (request) => {
      const ids = request.body.scans.map((s) => s.scanId);
      if (new Set(ids).size !== ids.length) throw Errors.validation('Duplicate scanId in batch');
      const results = await services.scans.sync(principalOf(request), request.body.scans.map((s) => toInput(s, 'offline')));
      return {
        results: await Promise.all(
          results.map(async (r) => (r.status === 'rejected' ? r : { ...r, scan: presentScan(await services.scans.withPhotoUrl(r.scan)) })),
        ),
      };
    },
  );

  app.post(
    '/scans/:id/photo',
    { onRequest: [app.authenticate], schema: { params: idParams, response: { 200: scanDto, ...errorResponses } } },
    async (request) => {
      const file = await request.file();
      if (!file) throw Errors.validation('Attach an image in the "file" field');
      const body = await file.toBuffer();
      return presentScan(await services.scans.attachPhoto(principalOf(request), request.params.id, { body, contentType: file.mimetype }));
    },
  );

  app.get(
    '/scans/:id',
    { onRequest: [app.authenticate], schema: { params: idParams, response: { 200: scanDto, ...errorResponses } } },
    async (request) => presentScan(await services.scans.get(principalOf(request), request.params.id)),
  );

  app.get(
    '/scans/my',
    { onRequest: [app.authenticate], schema: { querystring: pageQuery, response: { 200: pageOf(scanDto), ...errorResponses } } },
    async (request) => {
      const page = await services.scans.myHistory(principalOf(request), request.query);
      return { ...page, items: page.items.map(presentScan) };
    },
  );

  app.get(
    '/scans',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        querystring: z.intersection(
          pageQuery.extend({ roomId: z.uuid().optional(), userId: z.uuid().optional() }),
          optionalRangeQuery,
        ),
        response: { 200: pageOf(scanDto), ...errorResponses },
      },
    },
    async (request) => {
      const q = request.query;
      const page = await services.scans.list(
        principalOf(request),
        { roomId: q.roomId, userId: q.userId, range: q.from && q.to ? { from: q.from, to: q.to } : undefined },
        { page: q.page, pageSize: q.pageSize },
      );
      return { ...page, items: page.items.map(presentScan) };
    },
  );
};
