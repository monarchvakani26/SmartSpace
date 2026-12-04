import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';

const projectTypes = ['BEDROOM', 'LIVING_ROOM', 'KITCHEN', 'BATHROOM', 'OFFICE', 'FULL_HOME', 'COMMERCIAL', 'OTHER'] as const;
const projectStatuses = ['LEAD', 'DESIGNING', 'IN_PROGRESS', 'QUOTATION', 'APPROVED', 'ORDERED', 'INSTALLATION', 'COMPLETED', 'ON_HOLD'] as const;
const roomTypes = ['BEDROOM', 'MASTER_BEDROOM', 'KIDS_BEDROOM', 'LIVING_ROOM', 'KITCHEN', 'BATHROOM', 'DINING_ROOM', 'HOME_OFFICE', 'BALCONY', 'OTHER'] as const;
const feet = z.coerce.number().positive().max(500);

export const loginSchema = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });

export const projectCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  type: z.enum(projectTypes).optional(),
  clientId: z.string().min(1),
  designerId: z.string().min(1).optional(),
});

export const projectPatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
  type: z.enum(projectTypes).optional(),
  status: z.enum(projectStatuses).optional(),
  clientId: z.string().min(1).optional(),
  designerId: z.string().min(1).optional(),
});

export const roomCreateSchema = z.object({
  name: z.string().trim().max(200).optional(),
  type: z.enum(roomTypes).optional(),
  projectId: z.string().min(1),
  length: feet,
  width: feet,
  height: z.coerce.number().positive().max(50).optional(),
});

const layoutItemSchema = z.object({
  furnitureItemId: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  rotation: z.number().finite().optional(),
  widthFt: z.number().positive().max(500),
  heightFt: z.number().positive().max(500),
  customizations: z.unknown().optional(),
}).passthrough();

export const layoutPatchSchema = z.object({
  length: feet.optional(),
  width: feet.optional(),
  height: z.coerce.number().positive().max(50).optional(),
  items: z.array(layoutItemSchema).max(500).optional(),
});

/** Replaces req.body with the parsed value, or answers 400 with readable issues. */
export const validate = (schema: z.ZodTypeAny) => (req: Request, res: Response, next: NextFunction): void => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ error: 'Invalid request', issues: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    return;
  }
  req.body = result.data;
  next();
};

export const inventoryCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(100),
  unit: z.string().trim().min(1).max(50),
  stock: z.coerce.number().min(0).max(1e9),
  unitPrice: z.coerce.number().min(0).max(1e9),
  reorderLevel: z.coerce.number().min(0).max(1e9).optional(),
});
