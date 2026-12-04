import { Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from './auth.middleware';

const prisma = new PrismaClient();

/**
 * Only the DESIGNER role is restricted to its own projects. Admin, sales, estimator, procurement and installation
 * staff work across projects. Add a role to this list to narrow access further.
 */
export const OWNER_RESTRICTED_ROLES = ['DESIGNER'];

export function canAccessProject(user: { id: string; role: string } | undefined, project: { designerId: string | null }): boolean {
  if (!user) return false;
  if (!OWNER_RESTRICTED_ROLES.includes(user.role)) return true;
  return project.designerId === user.id;
}

/** Where-filter for project lists: designers see only their own projects. */
export function projectScope(user: AuthRequest['user']) {
  return user && OWNER_RESTRICTED_ROLES.includes(user.role) ? { designerId: user.id } : {};
}

/** Sends 404 (not 403, so IDs cannot be probed) and returns false when the project is missing or not the caller's. */
export async function requireProjectAccess(req: AuthRequest, res: Response, projectId: string | undefined): Promise<boolean> {
  const project = projectId ? await prisma.project.findUnique({ where: { id: projectId }, select: { designerId: true } }) : null;
  if (!project || !canAccessProject(req.user, project)) {
    res.status(404).json({ error: 'Project not found' });
    return false;
  }
  return true;
}

export const projectIdOfRoom = async (roomId: string) =>
  (await prisma.room.findUnique({ where: { id: roomId }, select: { projectId: true } }))?.projectId;
export const projectIdOfLayout = async (layoutId: string) =>
  (await prisma.roomLayout.findUnique({ where: { id: layoutId }, select: { room: { select: { projectId: true } } } }))?.room.projectId;
export const projectIdOfLayoutItem = async (itemId: string) =>
  (await prisma.layoutItem.findUnique({ where: { id: itemId }, select: { layout: { select: { room: { select: { projectId: true } } } } } }))?.layout.room.projectId;
