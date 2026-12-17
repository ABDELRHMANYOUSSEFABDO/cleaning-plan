import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { FREQUENCIES } from '../../domain/entities.js';
import { principalOf } from '../plugins/auth.js';
import { presentAdminRoom, presentMyRoom, presentProfile, presentSchedule } from '../presenters/index.js';
import { errorResponses, idParams } from '../schemas/common.js';
import { adminRoomDto, myRoomDto, profileDto, scheduleDto } from '../schemas/dto.js';
import type { RouteDeps } from './types.js';

const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');
const checklist = z.array(z.string().trim().min(1).max(60)).max(20)
  .refine((items) => new Set(items).size === items.length, 'Checklist items must be unique');
const roomFields = {
  name: z.string().trim().min(1).max(80),
  floor: z.number().int().min(-5).max(200),
  area: z.string().trim().max(80),
  checklist,
};
const scheduleFields = z.object({
  assignedTo: z.uuid(),
  frequency: z.enum(FREQUENCIES),
  weekday: z.number().int().min(0).max(6).nullable().default(null),
  windowStart: localTime,
  windowEnd: localTime,
});

export const roomRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { services }) => {
  app.get(
    '/rooms/my',
    { onRequest: [app.authenticate], schema: { response: { 200: z.array(myRoomDto), ...errorResponses } } },
    async (request) => (await services.rooms.myRooms(principalOf(request))).map(presentMyRoom),
  );

  app.get(
    '/rooms',
    { onRequest: [app.authenticate, app.requireAdmin], schema: { response: { 200: z.array(adminRoomDto), ...errorResponses } } },
    async (request) => (await services.rooms.listAll(principalOf(request))).map(presentAdminRoom),
  );

  app.post(
    '/rooms',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        body: z.object({ ...roomFields, area: roomFields.area.default(''), checklist: checklist.default([]) }),
        response: { 201: adminRoomDto, ...errorResponses },
      },
    },
    async (request, reply) => reply.status(201).send(presentAdminRoom(await services.rooms.create(principalOf(request), request.body))),
  );

  app.patch(
    '/rooms/:id',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        params: idParams,
        body: z
          .object({
            name: roomFields.name.optional(),
            floor: roomFields.floor.optional(),
            area: roomFields.area.optional(),
            checklist: checklist.optional(),
            isActive: z.boolean().optional(),
            regenerateQr: z.boolean().optional(),
          })
          .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
        response: { 200: adminRoomDto, ...errorResponses },
      },
    },
    async (request) => presentAdminRoom(await services.rooms.update(principalOf(request), request.params.id, request.body)),
  );

  app.post(
    '/rooms/:id/schedules',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        params: idParams,
        body: scheduleFields
          .refine((s) => s.windowEnd > s.windowStart, { message: 'The window must end after it starts', path: ['windowEnd'] })
          .refine((s) => (s.frequency === 'weekly') === (s.weekday !== null), {
            message: 'Weekly schedules need a weekday (0–6); other frequencies must not have one',
            path: ['weekday'],
          }),
        response: { 201: scheduleDto, ...errorResponses },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(presentSchedule(await services.rooms.addSchedule(principalOf(request), { roomId: request.params.id, ...request.body }))),
  );

  app.patch(
    '/schedules/:id',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        params: idParams,
        body: z
          .object({
            assignedTo: z.uuid().optional(),
            frequency: z.enum(FREQUENCIES).optional(),
            weekday: z.number().int().min(0).max(6).nullable().optional(),
            windowStart: localTime.optional(),
            windowEnd: localTime.optional(),
            isActive: z.boolean().optional(),
          })
          .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
        response: { 200: scheduleDto, ...errorResponses },
      },
    },
    async (request) => presentSchedule(await services.rooms.updateSchedule(principalOf(request), request.params.id, request.body)),
  );

  app.get(
    '/staff',
    { onRequest: [app.authenticate, app.requireAdmin], schema: { response: { 200: z.array(profileDto), ...errorResponses } } },
    async (request) => (await services.rooms.listStaff(principalOf(request))).map(presentProfile),
  );
};
