import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { principalOf } from '../plugins/auth.js';
import { presentAudit } from '../presenters/index.js';
import { dateTimeInput, errorResponses, optionalRangeQuery, pageOf, pageQuery } from '../schemas/common.js';
import { auditDto, chainDto } from '../schemas/dto.js';
import type { RouteDeps } from './types.js';

const DAY = 86_400_000;
const MAX_RANGE_DAYS = 93;

const rangeQuery = z
  .object({ from: dateTimeInput, to: dateTimeInput })
  .refine((v) => v.to > v.from, { message: '"to" must be after "from"', path: ['to'] })
  .refine((v) => v.to.getTime() - v.from.getTime() <= MAX_RANGE_DAYS * DAY, { message: `Range is limited to ${MAX_RANGE_DAYS} days`, path: ['to'] });

const occ = z.object({
  scheduleId: z.uuid(), roomId: z.uuid(), roomName: z.string(), floor: z.number(), assignedTo: z.uuid(),
  assigneeName: z.string(), day: z.string(), start: z.string(), end: z.string(), status: z.string(), late: z.boolean(),
});

export const reportRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { services }) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };

  app.get(
    '/reports/summary',
    {
      ...admin,
      schema: {
        response: {
          200: z.object({
            cleaningsToday: z.number(), overdueNow: z.number(), dueNow: z.number(), doneToday: z.number(),
            plannedToday: z.number(), staffOnDuty: z.number(), missedLast7Days: z.number(),
            overdue: z.array(occ),
            floors: z.array(z.object({
              floor: z.number(),
              rooms: z.array(z.object({ id: z.uuid(), name: z.string(), status: z.string(), assigneeName: z.string().nullable() })),
            })),
          }),
          ...errorResponses,
        },
      },
    },
    async (request) => {
      const s = await services.reports.summary(principalOf(request));
      return {
        ...s,
        overdue: s.overdue.map((o) => ({
          scheduleId: o.scheduleId, roomId: o.roomId, roomName: o.roomName, floor: o.floor, assignedTo: o.assignedTo,
          assigneeName: o.assigneeName, day: o.day, start: o.start.toISOString(), end: o.end.toISOString(), status: o.status, late: o.late,
        })),
      };
    },
  );

  app.get(
    '/reports/overdue',
    {
      ...admin,
      schema: {
        querystring: rangeQuery,
        response: {
          200: z.array(z.object({
            scheduleId: z.uuid(), roomId: z.uuid(), roomName: z.string(), floor: z.number(), assigneeName: z.string(),
            window: z.string(), lateCount: z.number(),
            missed: z.array(z.object({ day: z.string(), start: z.string(), end: z.string(), status: z.enum(['overdue', 'missed']) })),
          })),
          ...errorResponses,
        },
      },
    },
    async (request) =>
      (await services.reports.overdue(principalOf(request), request.query)).map((g) => ({
        ...g,
        missed: g.missed.map((m) => ({ ...m, start: m.start.toISOString(), end: m.end.toISOString() })),
      })),
  );

  app.get(
    '/reports/proof',
    {
      ...admin,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: { querystring: rangeQuery.and(z.object({ roomId: z.uuid().optional(), format: z.enum(['pdf', 'csv']).default('pdf') })) },
    },
    async (request, reply) => {
      const q = request.query;
      const file = await services.reports.proof(principalOf(request), { roomId: q.roomId, range: { from: q.from, to: q.to }, format: q.format });
      return reply
        .header('content-type', file.contentType)
        .header('content-disposition', `attachment; filename="${file.filename}"`)
        .header('cache-control', 'no-store')
        .send(file.body);
    },
  );

  app.get(
    '/audit',
    {
      ...admin,
      schema: {
        querystring: z.intersection(pageQuery.extend({ roomId: z.uuid().optional(), userId: z.uuid().optional() }), optionalRangeQuery),
        response: { 200: pageOf(auditDto), ...errorResponses },
      },
    },
    async (request) => {
      const q = request.query;
      const page = await services.reports.auditTrail(
        principalOf(request),
        { roomId: q.roomId, userId: q.userId, range: q.from && q.to ? { from: q.from, to: q.to } : undefined },
        { page: q.page, pageSize: q.pageSize },
      );
      return { ...page, items: page.items.map(presentAudit) };
    },
  );

  app.get(
    '/audit/verify',
    { ...admin, config: { rateLimit: { max: 30, timeWindow: '1 minute' } }, schema: { response: { 200: chainDto, ...errorResponses } } },
    async (request) => services.reports.verifyChain(principalOf(request)),
  );

};
