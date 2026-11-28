type SessionLike = {
	user?: { role?: string | null; labId?: string | null; labIds?: string[] | null; assignedLabIds?: string[] | null };
	role?: string | null;
	labId?: string | null;
	labIds?: string[] | null;
} | null | undefined;

const ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

/** Returns null for unrestricted admins, otherwise the labs assigned to the signed-in user. */
export function getAccessibleLabIds(session: SessionLike): string[] | null {
	const user = session?.user;
	const role = user?.role ?? session?.role ?? '';
	if (ADMIN_ROLES.has(role)) return null;

	const ids = user?.labIds ?? session?.labIds;
	if (Array.isArray(ids) && ids.length) return Array.from(new Set(ids.filter(Boolean)));
	const legacyLabId = user?.labId ?? session?.labId;
	return legacyLabId ? [legacyLabId] : [];
}

/** Returns assigned labs even for admin roles; use when a screen is scoped to assignments. */
export function getAssignedLabIds(session: SessionLike): string[] {
	const user = session?.user;
	const ids = user?.assignedLabIds ?? user?.labIds ?? session?.labIds;
	if (Array.isArray(ids) && ids.length) return Array.from(new Set(ids.filter(Boolean)));
	const legacyLabId = user?.labId ?? session?.labId;
	return legacyLabId ? [legacyLabId] : [];
}

export function canAccessLab(session: SessionLike, labId: string | null | undefined): boolean {
	const allowed = getAccessibleLabIds(session);
	return allowed === null || Boolean(labId && allowed.includes(labId));
}

/** Prisma filter for a requested lab; non-admins always stay within assigned labs. */
export function labScopeWhere(session: SessionLike, requestedLabId?: string | null) {
	const allowed = getAccessibleLabIds(session);
	if (allowed === null) return requestedLabId ? { labId: requestedLabId } : {};
	if (requestedLabId) return { labId: allowed.includes(requestedLabId) ? requestedLabId : '__UNASSIGNED_LAB__' };
	return { labId: { in: allowed } };
}
