import { NextResponse } from 'next/server';
import { auth } from '../../../../lib/auth';
import { prisma } from '../../../../lib/db';
import { labScopeWhere } from '../../../../lib/labAccess';

const STATUS_OPTIONS = [
	'TBI',
	'Not Responding',
	'Rescheduled',
	'Need Confirmation',
	'Confirmed',
	'Medical Done',
	'Cancelled',
	'Report - InProgress',
	'Report - Completed',
] as const;

type BulkFailure = {
	id: string;
	clientName: string | null;
	clientRef: string | null;
	reason: string;
};

export async function POST(req: Request) {
	try {
		const session = await auth();
		const userId = session?.user?.id;
		if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

		const currentUser = await prisma.user.findUnique({
			where: { id: userId },
			select: { role: true },
		});
		const role = currentUser?.role?.trim().toUpperCase();
		if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
			return NextResponse.json({ error: 'Only Admins and Super Admins can change appointment statuses in bulk.' }, { status: 403 });
		}

		const body = await req.json().catch(() => ({}));
		const requestedIds: string[] = [];
		if (Array.isArray(body?.appointmentIds)) {
			for (const value of body.appointmentIds as unknown[]) {
				if (typeof value === 'string' && value.trim()) requestedIds.push(value.trim());
			}
		}
		const ids: string[] = Array.from(new Set<string>(requestedIds));
		const targetStatus = typeof body?.status === 'string' ? body.status.trim() : '';

		if (ids.length < 1) {
			return NextResponse.json({ error: 'Select at least one appointment.' }, { status: 400 });
		}
		if (!STATUS_OPTIONS.includes(targetStatus as typeof STATUS_OPTIONS[number])) {
			return NextResponse.json({ error: 'Select a valid appointment status.' }, { status: 400 });
		}

		const scopedAppointments = await prisma.appointment.findMany({
			where: { id: { in: ids }, ...labScopeWhere(session), isActive: 1 },
			select: { id: true, clientName: true, clientRef: true },
		});
		const appointmentById = new Map(scopedAppointments.map((appointment) => [appointment.id, appointment]));
		const updatedIds: string[] = [];
		const failures: BulkFailure[] = [];

		for (const id of ids) {
			const appointment = appointmentById.get(id);
			if (!appointment) {
				failures.push({
					id,
					clientName: null,
					clientRef: null,
					reason: 'Appointment was not found, is inactive, or is outside your lab access.',
				});
				continue;
			}

			try {
				const result = await prisma.appointment.updateMany({
					where: { id, ...labScopeWhere(session), isActive: 1 },
					data: { status: targetStatus },
				});
				if (result.count !== 1) {
					failures.push({
						id,
						clientName: appointment.clientName,
						clientRef: appointment.clientRef,
						reason: 'Appointment changed or became inactive before the status update.',
					});
					continue;
				}
				updatedIds.push(id);
			} catch {
				failures.push({
					id,
					clientName: appointment.clientName,
					clientRef: appointment.clientRef,
					reason: 'The status update failed. Please retry this appointment.',
				});
			}
		}

		return NextResponse.json({
			targetStatus,
			requestedCount: ids.length,
			updatedCount: updatedIds.length,
			updatedIds,
			failureCount: failures.length,
			failures,
		});
	} catch (error: any) {
		return NextResponse.json({ error: error?.message || 'Bulk status update failed.' }, { status: 500 });
	}
}
