'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
	CalendarPlus, Search, ChevronDown, ChevronUp, SlidersHorizontal,
	Trash2, X, AlertTriangle, Info, FileDown, ListChecks,
} from 'lucide-react';
import {
	ResponsiveContainer, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip,
} from 'recharts';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

/* ========= Types ========= */

type Vendor = { id: string; vendorId: string; tpaName: string; nickName: string; };
type Lab = { id: string; labCode: string; name: string; vendors?: Vendor[]; nickName: string; };
type Insurance = { id: string; code: string | null; name: string; address: string | null; nickName: string; };

type AssignedUser = {
	id: string;
	name?: string | null;
	email?: string | null;
	userId?: string | null;
};

type StaffUser = {
	id: string;
	name?: string | null;
	userId?: string | null;
	email?: string | null;
	role?: string | null;
	labId?: string | null;
	assignedLabIds?: string[];
	isActive?: boolean | number | null;
	lab?: { id?: string; name?: string | null } | null;
};

type Appointment = {
	id: string;
	apptAt: string;
	vendorId: string | null;
	insuranceCompanyId: string | null;
	labId: string | null;

	clientName: string | null;
	clientRef: string | null;
	gender: string | null;
	age: number | null;
	phone: string | null;

	visitType: string | null;
	location: string | null;
	status: string | null;

	serviceType: string | null;
	paymentStatus: string | null;
	extraChargeRs: number | null;

	testAmountRs?: number | null;

	paymentDate: string | null;
	createdAt: string;

	addressRemark?: string | null;
	assignedAt?: string | null;
	assignedToId?: string | null;
	assignedTo?: AssignedUser | null;

	bloodTest?: 'FB' | 'B' | 'No' | null;
	urineTest?: boolean | 'Yes' | 'No' | null;
	ecg?: boolean | 'Yes' | 'No' | null;
	tmt?: boolean | 'Yes' | 'No' | null;
	twoDEcho?: boolean | null;
	usgScan?: boolean | null;
	applicationForm?: 'MER' | 'FMR' | 'ALL' | 'DIGITAL_MER' | null;
	testSummary?: string;
};

const GENDER_OPTS = ['Male', 'Female'] as const;
const VISIT_TYPE_OPTS = [
	{ value: 'CENTER', label: 'Center' },
	{ value: 'HOME', label: 'Home' },
] as const;
const STATUS_OPTS = [
	'TBI', 'Not Responding', 'Rescheduled', 'Need Confirmation', 'Confirmed',
	'Medical Done', 'Cancelled', 'Report - InProgress', 'Report - Completed',
] as const;
const PAYMENT_STATUS_OPTS = ['TBI', 'Paid', 'Not Paid', 'On Account'] as const;
const SERVICE_TYPE_OPTS = ['Local', 'Outer', 'OutSource'] as const;
const TEST_FILTER_OPTS = [
	{ value: '', label: 'All' },
	{ value: 'TMT', label: 'TMT' },
	{ value: '2D ECHO', label: '2D Echo' },
	{ value: 'USG SCAN', label: 'USG Scan' },
] as const;

/* ========= Helpers ========= */

function toDateLocalValue(d?: string | Date | null) {
	if (!d) return '';
	const dt = typeof d === 'string' ? new Date(d.includes('T') ? d : d.replace(' ', 'T')) : d;
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}
function formatDateOnly(iso?: string | null): string {
	if (!iso) return '';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '';
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function getCurrentMonthBounds() {
	const pad = (n: number) => String(n).padStart(2, '0');
	const now = new Date();
	const start = new Date(now.getFullYear(), now.getMonth(), 1);
	const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
	const from = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
	const to = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`;
	return { from, to };
}
function statusClasses(s?: string | null) {
	const key = (s || '').trim().toLowerCase();
	switch (key) {
		case 'tbi': return 'bg-purple-100 text-purple-800';
		case 'on hold':
		case 'not responding': return 'bg-yellow-100 text-yellow-800';
		case 'waiting for response': return 'bg-gray-100 text-gray-800';
		case 'rescheduled': return 'bg-red-100 text-red-800';
		case 'need confirmation': return 'bg-orange-100 text-orange-800';
		case 'appointment confirmed':
		case 'confirmed': return 'bg-cyan-100 text-cyan-800';
		case 'sample collected': return 'bg-orange-100 text-orange-800';
		case 'medical done': return 'bg-blue-100 text-blue-800';
		case 'cancelled': return 'bg-blue-200 text-blue-900';
		case 'report - inprogress':
		case 'onprocess': return 'bg-yellow-200 text-black-900';
		case 'report - completed':
		case 'completed': return 'bg-green-100 text-green-800';
		case 'report - submitted':
		case 'submitted': return 'bg-green-100 text-green-800';
		default: return 'bg-gray-100 text-gray-800';
	}
}

function statusPdfStyle(s?: string | null): {
	fillColor: [number, number, number];
	textColor: [number, number, number];
} {
	const key = (s || '').trim().toLowerCase();

	switch (key) {
		case 'tbi':
			return { fillColor: [243, 232, 255], textColor: [107, 33, 168] };
		case 'on hold':
		case 'not responding':
			return { fillColor: [254, 249, 195], textColor: [133, 77, 14] };
		case 'waiting for response':
			return { fillColor: [243, 244, 246], textColor: [31, 41, 55] };
		case 'rescheduled':
			return { fillColor: [254, 226, 226], textColor: [153, 27, 27] };
		case 'need confirmation':
			return { fillColor: [252, 231, 243], textColor: [131, 24, 67] };
		case 'appointment confirmed':
		case 'confirmed':
			return { fillColor: [207, 250, 254], textColor: [21, 94, 117] };
		case 'sample collected':
			return { fillColor: [255, 237, 213], textColor: [154, 52, 18] };
		case 'medical done':
			return { fillColor: [219, 234, 254], textColor: [30, 64, 175] };
		case 'cancelled':
			return { fillColor: [191, 219, 254], textColor: [30, 58, 138] };
		case 'report - inprogress':
		case 'onprocess':
			return { fillColor: [254, 240, 138], textColor: [17, 24, 39] };
		case 'report - completed':
		case 'completed':
		case 'report - submitted':
		case 'submitted':
			return { fillColor: [220, 252, 231], textColor: [22, 101, 52] };
		default:
			return { fillColor: [243, 244, 246], textColor: [31, 41, 55] };
	}
}

function buildTrend(
	appts: Appointment[],
	opts: { labId: string; from: string; to: string },
) {
	const byDay = new Map<string, number>();

	let f = opts.from || '';
	let t = opts.to || '';
	if (f && t && f > t) [f, t] = [t, f];

	for (const r of appts) {
		if (opts.labId && r.labId !== opts.labId) continue;
		const ymd = formatDateOnly(r.apptAt);
		if (!ymd) continue;
		if (f && ymd < f) continue;
		if (t && ymd > t) continue;
		byDay.set(ymd, (byDay.get(ymd) ?? 0) + 1);
	}

	return Array.from(byDay.entries())
		.sort((a, b) => (a[0] < b[0] ? -1 : 1))
		.map(([date, count]) => ({ date, count }));
}

function formatTestCodes(a: Appointment): string {
	const parts: string[] = [];
	if (a.bloodTest === 'FB') parts.push('FB');
	else if (a.bloodTest === 'B') parts.push('B');

	if (a.urineTest === true || a.urineTest === 'Yes') parts.push('U');
	if (a.ecg === true || a.ecg === 'Yes') parts.push('ECG');
	if ((a as any).tmt === true || (a as any).tmt === 'Yes') parts.push('TMT');
	if (a.twoDEcho) parts.push('2D Echo');
	if (a.usgScan) parts.push('USG Scan');

	if (a.applicationForm === 'DIGITAL_MER') {
		parts.push('Digital MER');
	} else if (a.applicationForm === 'MER' || a.applicationForm === 'FMR' || a.applicationForm === 'ALL') {
		parts.push(a.applicationForm);
	}
	return parts.join(',');
}

function money(n: any) {
	const num = Number(n);
	return Number.isFinite(num) ? num : 0;
}

function numberInputToNullable(value: string): number | null {
	const v = value.trim();
	if (v === '') return null;
	const num = Number(v);
	return Number.isFinite(num) ? num : null;
}

function sanitizeWorksheetName(name: string) {
	const cleaned = (name || 'Sheet')
		.replaceAll(/[\\/*?:[\]]/g, ' ')
		.replaceAll(/\s+/g, ' ')
		.trim();
	return cleaned.slice(0, 31) || 'Sheet';
}

function getAssignedStaffName(a: Appointment) {
	return (
		a.assignedTo?.name?.trim() ||
		a.assignedTo?.userId?.trim() ||
		a.assignedTo?.email?.trim() ||
		(a.assignedToId ? `Assigned staff (${a.assignedToId})` : '')
	);
}

/* ========= Small UI bits ========= */

function Pill({
	active,
	children,
	onClick,
}: Readonly<{
	active: boolean;
	children: React.ReactNode;
	onClick: () => void;
}>) {
	return (
		<button
			type="button"
			onClick={onClick}
			className={[
				'px-3 py-1.5 rounded-full border text-sm transition',
				active ? 'bg-brand text-white border-brand' : 'bg-white hover:bg-gray-50',
			].join(' ')}
		>
			{children}
		</button>
	);
}

function Toggle({
	checked,
	onChange,
	label,
}: Readonly<{ checked: boolean; onChange: (checked: boolean) => void; label: string }>) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			onClick={() => onChange(!checked)}
			className="inline-flex items-center gap-2 rounded-full focus:outline-none focus:ring-2 focus:ring-brand/40"
		>
			<span className={`relative h-6 w-11 rounded-full transition-colors ${checked ? 'bg-brand' : 'bg-gray-300'}`}>
				<span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
			</span>
			<span className="text-xs text-gray-600">{checked ? 'On' : 'Off'}</span>
		</button>
	);
}

/* ========= Page ========= */

export default function AppointmentsPage() {
	const { data: authSession } = useSession();
	const canBulkChangeStatus = ['ADMIN', 'SUPER_ADMIN'].includes(
		String((authSession?.user as any)?.role ?? '').trim().toUpperCase(),
	);
	const [loading, setLoading] = useState(false);
	const [rows, setRows] = useState<Appointment[]>([]);
	const [vendors, setVendors] = useState<Vendor[]>([]);
	const [labs, setLabs] = useState<Lab[]>([]);
	const [insurers, setInsurers] = useState<Insurance[]>([]);
	const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
	const [allStaffAccess, setAllStaffAccess] = useState(false);

	const [editingId, setEditingId] = useState<string | null>(null);
	const [apptAt, setApptAt] = useState<string>(toDateLocalValue(new Date()));
	const [labId, setLabId] = useState<string>('');
	const [vendorId, setVendorId] = useState<string>('');
	const [insuranceCompanyId, setInsuranceCompanyId] = useState<string>('');

	const [clientName, setClientName] = useState('');
	const [clientRef, setClientRef] = useState('');
	const [status, setStatus] = useState<string>('TBI');
	const [visitType, setVisitType] = useState<string>('CENTER');
	const [location, setLocation] = useState('');

	const [gender, setGender] = useState<string>('');
	const [age, setAge] = useState<string>('');
	const [phone, setPhone] = useState('');
	const [serviceType, setServiceType] = useState('');
	const [paymentStatus, setPaymentStatus] = useState<string>('TBI');
	const [extraChargeRs, setExtraChargeRs] = useState<string>('');
	const [testAmountRs, setTestAmountRs] = useState<string>('');
	const [paymentDate, setPaymentDate] = useState<string>('');

	const extraRef = useRef<HTMLInputElement | null>(null);

	const [testsOpen, setTestsOpen] = useState(false);
	const [bloodTest, setBloodTest] = useState<'FB' | 'B' | 'No'>('No');
	const [urineTest, setUrineTest] = useState(false);
	const [ecg, setEcg] = useState(false);
	const [tmt, setTmt] = useState(false);
	const [twoDEcho, setTwoDEcho] = useState(false);
	const [usgScan, setUsgScan] = useState(false);
	const [applicationForm, setApplicationForm] = useState<'MER' | 'FMR' | 'ALL' | 'DIGITAL_MER'>('MER');

	const [pendingCreate, setPendingCreate] = useState(false);

	const [formOk, setFormOk] = useState<string | null>(null);
	const [listErr, setListErr] = useState<string | null>(null);

	const [reqOpen, setReqOpen] = useState(false);
	const [reqList, setReqList] = useState<string[]>([]);

	const { from: monthFrom, to: monthTo } = getCurrentMonthBounds();
	const [q, setQ] = useState('');
	const [fDateFrom, setFDateFrom] = useState<string>(monthFrom);
	const [fDateTo, setFDateTo] = useState<string>(monthTo);
	const [fStatus, setFStatus] = useState<string>('');
	const [fLabId, setFLabId] = useState<string>('');
	const [fTpaId, setFTpaId] = useState<string>('');
	const [fVisitType, setFVisitType] = useState<string>('');
	const [fServiceType, setFServiceType] = useState<string>('');
	const [fAssignedToId, setFAssignedToId] = useState<string>('');
	const [fTest, setFTest] = useState<string>('');

	type TableSortKey =
		| 'date' | 'lab' | 'tpa' | 'ins' | 'client' | 'proposal'
		| 'mobile' | 'visit' | 'location' | 'status'
		| 'serviceType' | 'payment' | 'extra' | 'testAmount' | 'totalAmount' | 'paymentDate'
		| 'gender' | 'age'
		| 'tests' | 'assignedStaff';

	const [sortKey, setSortKey] = useState<TableSortKey>('date');
	const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

	type ColKey =
		| 'date' | 'lab' | 'tpa' | 'ins' | 'client' | 'proposal'
		| 'status' | 'visit' | 'location'
		| 'gender' | 'age' | 'mobile'
		| 'serviceType' | 'payment' | 'extra' | 'testAmount' | 'totalAmount' | 'paymentDate'
		| 'tests' | 'assignedStaff';

	const [visibleCols, setVisibleCols] = useState<Record<ColKey, boolean>>({
		date: true,
		lab: true,
		tpa: true,
		ins: true,
		client: true,
		proposal: true,
		status: true,
		visit: true,
		location: false,
		gender: false,
		age: false,
		mobile: false,
		serviceType: false,
		payment: false,
		extra: false,
		testAmount: false,
		totalAmount: true,
		paymentDate: false,
		tests: false,
		assignedStaff: true,
	});

	const visibleColCount = useMemo(
		() => Object.values(visibleCols).filter(Boolean).length,
		[visibleCols],
	);
	const tableColumnCount = visibleColCount + (canBulkChangeStatus ? 1 : 0);

	const [colsOpen, setColsOpen] = useState(false);
	const [rangeOpen, setRangeOpen] = useState(false);
	const colsRef = useRef<HTMLDivElement | null>(null);
	const rangeRef = useRef<HTMLDivElement | null>(null);
	const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);

	const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
	const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);
	const [bulkStatusOpen, setBulkStatusOpen] = useState(false);
	const [bulkStatus, setBulkStatus] = useState<string>(STATUS_OPTS[0]);
	const [bulkStatusSaving, setBulkStatusSaving] = useState(false);
	const [bulkStatusError, setBulkStatusError] = useState<string | null>(null);
	const [bulkStatusResult, setBulkStatusResult] = useState<{
		updatedCount: number;
		failureCount: number;
		failures: Array<{ id: string; clientName: string | null; clientRef: string | null; reason: string }>;
	} | null>(null);
	const suppressVendorResetRef = useRef(false);

	const [delOpen, setDelOpen] = useState(false);
	const [delLoading, setDelLoading] = useState(false);
	const [delErr, setDelErr] = useState<string | null>(null);

	type InlineAmountField = 'extraChargeRs' | 'testAmountRs';
	const [inlineEdit, setInlineEdit] = useState<{
		rowId: string;
		field: InlineAmountField;
		value: string;
	} | null>(null);
	const [inlineSaving, setInlineSaving] = useState(false);

	const [staffEdit, setStaffEdit] = useState<{ rowId: string; assignedToId: string } | null>(null);
	const [staffSavingRowId, setStaffSavingRowId] = useState<string | null>(null);
	const [staffEditError, setStaffEditError] = useState<string | null>(null);

	useEffect(() => {
		function onDoc(e: MouseEvent) {
			const t = e.target as Node;
			if (colsRef.current && !colsRef.current.contains(t)) setColsOpen(false);
			if (rangeRef.current && !rangeRef.current.contains(t)) setRangeOpen(false);
		}
		document.addEventListener('mousedown', onDoc);
		return () => document.removeEventListener('mousedown', onDoc);
	}, []);

	const toggleCol = (k: ColKey) => setVisibleCols(v => ({ ...v, [k]: !v[k] }));

	async function load() {
		setLoading(true);
		setListErr(null);
		try {
			const [rVendors, rLabs, rAppts, rIns, rAssignments] = await Promise.all([
				fetch('/api/vendors', { cache: 'no-store' }),
				fetch('/api/labs?scope=appointments', { cache: 'no-store' }),
				fetch('/api/appointments?scope=appointments&status=&source=&q=', { cache: 'no-store' }),
				fetch('/api/insurance', { cache: 'no-store' }),
				fetch('/api/appointments/outer-assignments?staffScope=appointments', { cache: 'no-store' }),
			]);
			const [vendorsJson, labsJson, apptsJson, insJson, assignmentsJson] = await Promise.all([
			rVendors.json().catch(() => []),
			rLabs.json().catch(() => []),
			rAppts.json().catch(() => []),
			rIns.json().catch(() => []),
			rAssignments.json().catch(() => ({})),
			]);
			if (!rVendors.ok) throw new Error((vendorsJson as any)?.error || 'Load vendors failed');
			if (!rLabs.ok) throw new Error((labsJson as any)?.error || 'Load labs failed');
			if (!rAppts.ok) throw new Error((apptsJson as any)?.error || 'Load appointments failed');
			if (!rIns.ok) throw new Error((insJson as any)?.error || 'Load insurance failed');

			setVendors(Array.isArray(vendorsJson) ? vendorsJson : []);
			setLabs(Array.isArray(labsJson) ? labsJson : []);

			// Merge assignment data so staff names remain visible even if /api/appointments
			// does not return assignedTo/addressRemark for every appointment.
			const assignmentRows = rAssignments.ok && Array.isArray((assignmentsJson as any)?.rows)
				? (assignmentsJson as any).rows
				: [];
			const assignmentUsers: StaffUser[] =
				rAssignments.ok && Array.isArray((assignmentsJson as any)?.users)
					? (assignmentsJson as any).users
					: [];
			const assignmentById = new Map<string, any>(
				assignmentRows.map((assignment: any) => [assignment.id, assignment]),
			);
			const userById = new Map<string, StaffUser>(assignmentUsers.map(user => [user.id, user]));
			setRows(Array.isArray(apptsJson) ? apptsJson.map((appointment: Appointment) => {
				const assignment = assignmentById.get(appointment.id);
				const assignedToId = appointment.assignedToId ?? assignment?.assignedToId ?? null;
				const assignedUser = assignedToId ? userById.get(assignedToId) : undefined;
				return {
					...appointment,
					addressRemark: appointment.addressRemark ?? assignment?.addressRemark ?? null,
					assignedToId,
					assignedAt: appointment.assignedAt ?? assignment?.assignedAt ?? null,
					assignedTo: appointment.assignedTo ?? (assignedUser ? {
						id: assignedUser.id,
						name: assignedUser.name ?? null,
						userId: assignedUser.userId ?? null,
						email: assignedUser.email ?? null,
					} : null),
				};
			}) : []);
			setInsurers(Array.isArray(insJson) ? insJson : []);
			setStaffUsers(assignmentUsers);
			setAllStaffAccess(Boolean((assignmentsJson as any)?.allStaffAccess));
		} catch (e: any) {
			setListErr(e?.message || 'Network error');
			setVendors([]);
			setLabs([]);
			setRows([]);
			setInsurers([]);
			setStaffUsers([]);
			setAllStaffAccess(false);
		} finally {
			setLoading(false);
		}
	}
	useEffect(() => { load(); }, []);

	useEffect(() => {
		if (suppressVendorResetRef.current) {
			suppressVendorResetRef.current = false;
			return;
		}
		setVendorId('');
	}, [labId]);

	useEffect(() => {
		const isOuterSvc = (serviceType || '').trim().toLowerCase() === 'outer';
		const extraEmpty = !extraChargeRs || Number(extraChargeRs) <= 0;
		if (isOuterSvc && extraEmpty) setTimeout(() => extraRef.current?.focus(), 0);
	}, [serviceType, extraChargeRs]);

	function resetForm() {
		setEditingId(null);
		setSelectedRowId(null);
		setApptAt(toDateLocalValue(new Date()));
		setLabId('');
		setVendorId('');
		setInsuranceCompanyId('');
		setClientName('');
		setClientRef('');
		setStatus('TBI');
		setVisitType('CENTER');
		setLocation('');
		setGender('');
		setAge('');
		setPhone('');
		setServiceType('');
		setPaymentStatus('TBI');
		setExtraChargeRs('');
		setTestAmountRs('');
		setPaymentDate('');
		setFormOk(null);

		setBloodTest('No');
		setUrineTest(false);
		setEcg(false);
		setTmt(false);
		setTwoDEcho(false);
		setUsgScan(false);
		setApplicationForm('MER');

		setPendingCreate(false);
		setInlineEdit(null);
		setStaffEdit(null);
		setStaffEditError(null);
	}

	function validateRequiredFields(): string[] {
		const missing: string[] = [];
		if (!apptAt) missing.push('Appointment Date');
		if (!labId) missing.push('Lab Name');
		if (!clientName.trim()) missing.push('Client Name');
		if (!clientRef.trim()) missing.push('Client ID / Proposal No');
		if (!gender) missing.push('Gender');
		if (!serviceType) missing.push('Service Type');
		if (!visitType) missing.push('Type of Visit');
		if (!status) missing.push('Status');
		if (!paymentStatus) missing.push('Payment Status');

		const isOuterSvc = (serviceType || '').trim().toLowerCase() === 'outer';
		const extraNum = extraChargeRs === '' ? NaN : Number(extraChargeRs);
		const extraValid = Number.isFinite(extraNum) && extraNum > 0;
		if (isOuterSvc && !extraValid) missing.push('Travel/OS Amt (Rs)');

		return missing;
	}

	async function onSubmit(e: React.FormEvent) {
		e.preventDefault();
		setFormOk(null);

		const missing = validateRequiredFields();
		if (missing.length) {
			const ordered = [
				'Lab Name',
				'Client Name',
				'Client ID / Proposal No',
				'Gender',
				'Service Type',
				'Travel/OS Amt (Rs)',
			];
			const display = ordered.filter(x => missing.includes(x));
			setReqList(display.length ? display : missing);
			setReqOpen(true);
			if (missing.includes('Travel/OS Amt (Rs)')) setTimeout(() => extraRef.current?.focus(), 0);
			return;
		}

		if (!editingId) {
			setPendingCreate(true);
			setTestsOpen(true);
			return;
		}

		const payload = {
			apptAt,
			labId,
			vendorId: vendorId || null,
			insuranceVendorId: vendorId || null,
			insuranceCompanyId: insuranceCompanyId || null,

			clientName: clientName || null,
			clientRef: clientRef || null,
			gender: gender || null,
			age: age ? Number(age) : null,
			phone: phone || null,

			visitType,
			location: location || null,
			status,

			serviceType: serviceType || null,
			paymentStatus,
			extraChargeRs: extraChargeRs ? Number(extraChargeRs) : null,
			testAmountRs: testAmountRs ? Number(testAmountRs) : null,

			paymentDate: paymentDate ? `${paymentDate}T00:00:00` : null,

			source: 'INSURANCE',
			notes: null,
		};

		try {
			const res = await fetch(`/api/appointments/${editingId}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				setReqList([(data as any)?.error || 'Save failed']);
				setReqOpen(true);
				return;
			}
			setFormOk('Updated!');
			await load();
		} catch (e: any) {
			setReqList([e?.message || 'Network error']);
			setReqOpen(true);
		}
	}

	function startEdit(a: Appointment) {
		setSelectedRowId(a.id);
		setEditingId(a.id);
		setApptAt(toDateLocalValue(a.apptAt));

		suppressVendorResetRef.current = true;
		setLabId(a.labId || '');
		setVendorId(a.vendorId || '');

		setInsuranceCompanyId(a.insuranceCompanyId || '');
		setClientName(a.clientName || '');
		setClientRef(a.clientRef || '');
		setStatus(a.status || 'TBI');
		setVisitType(a.visitType || 'CENTER');
		setLocation(a.location || '');

		setGender(a.gender || '');
		setAge(a.age != null ? String(a.age) : '');
		setPhone(a.phone || '');
		setServiceType(a.serviceType === 'Others' ? 'OutSource' : a.serviceType || '');
		setPaymentStatus(a.paymentStatus || 'TBI');
		setExtraChargeRs(a.extraChargeRs != null ? String(a.extraChargeRs) : '');
		setTestAmountRs(a.testAmountRs != null ? String(a.testAmountRs) : '');

		setPaymentDate(formatDateOnly(a.paymentDate));
		setFormOk(null);

		setBloodTest((a.bloodTest as any) ?? 'No');
		setUrineTest(a.urineTest === true || a.urineTest === 'Yes');
		setEcg(a.ecg === true || a.ecg === 'Yes');
		setTmt(a.tmt === true || a.tmt === 'Yes');
		setTwoDEcho(a.twoDEcho === true);
		setUsgScan(a.usgScan === true);
		setApplicationForm((a.applicationForm as any) ?? 'MER');

		setPendingCreate(false);
	}

	function inDateRangeDateOnly(apptISO: string, fromYmd: string, toYmd: string) {
		const ymd = formatDateOnly(apptISO);
		if (!ymd) return false;
		let f = fromYmd || '';
		let t = toYmd || '';
		if (f && t && f > t) [f, t] = [t, f];
		if (f && ymd < f) return false;
		if (t && ymd > t) return false;
		return true;
	}

	const getTotalAmount = (r: Appointment) => {
		return money(r.extraChargeRs) + money(r.testAmountRs);
	};

	const getSortVal = (r: Appointment, key: any): string | number => {
		switch (key) {
			case 'date': {
				const ymd = formatDateOnly(r.apptAt);
				return ymd ? Number(ymd.replaceAll('-', '')) : 0;
			}
			case 'lab': {
				const lab = labs.find(l => l.id === r.labId);
				return (lab?.name || '').toLowerCase();
			}
			case 'tpa': {
				const lab = labs.find(l => l.id === r.labId);
				const vendor = lab?.vendors?.find(v => v.id === r.vendorId) || vendors.find(v => v.id === r.vendorId);
				return (vendor?.tpaName || '').toLowerCase();
			}
			case 'ins': {
				const ins = insurers.find(i => i.id === r.insuranceCompanyId);
				return (ins?.name || '').toLowerCase();
			}
			case 'assignedStaff': return getAssignedStaffName(r).toLowerCase();
			case 'client': return (r.clientName || '').toLowerCase();
			case 'proposal': return (r.clientRef || '').toLowerCase();
			case 'mobile': return (r.phone || '').toLowerCase();
			case 'visit': return (r.visitType || '').toLowerCase();
			case 'location': return (r.location || '').toLowerCase();
			case 'status': return (r.status || '').toLowerCase();
			case 'serviceType': return (r.serviceType || '').toLowerCase();
			case 'payment': return (r.paymentStatus || '').toLowerCase();
			case 'extra': return r.extraChargeRs ?? -1;
			case 'testAmount': return r.testAmountRs ?? -1;
			case 'totalAmount': return getTotalAmount(r);
			case 'paymentDate': {
				const ymd = formatDateOnly(r.paymentDate);
				return ymd ? Number(ymd.replaceAll('-', '')) : 0;
			}
			case 'gender': return (r.gender || '').toLowerCase();
			case 'age': return r.age ?? -1;
			case 'tests': return (r.testSummary ?? formatTestCodes(r)).toLowerCase();
			default: return '';
		}
	};

	const staffOptions = useMemo<StaffUser[]>(() => {
		const map = new Map<string, StaffUser>();

		// The Outer Assignment API provides the available staff list.
		for (const user of staffUsers) {
			if (!user?.id) continue;
			map.set(user.id, user);
		}

		// Keep the current assignment selectable even if the user is inactive or
		// the appointments endpoint returns only assignedToId without the relation.
		// This lets the user replace an existing assignment with another staff member.
		for (const row of rows) {
			if (!row.assignedToId || map.has(row.assignedToId)) continue;
			map.set(row.assignedToId, {
				id: row.assignedToId,
				name: getAssignedStaffName(row) || `Currently assigned (${row.assignedToId})`,
				userId: row.assignedTo?.userId ?? row.assignedToId,
				email: row.assignedTo?.email ?? null,
			});
		}

		return Array.from(map.values()).sort((a, b) => {
			const nameA = a.name || a.userId || a.email || a.id;
			const nameB = b.name || b.userId || b.email || b.id;
			return nameA.localeCompare(nameB);
		});
	}, [staffUsers, rows]);

	const assignedStaffOptions = useMemo(() => {
		const map = new Map<string, string>();
		for (const staff of staffUsers) {
			const matchesLab = !fLabId || staff.labId === fLabId || staff.assignedLabIds?.includes(fLabId);
			if (!matchesLab || !staff.id) continue;
			map.set(staff.id, staff.name?.trim() || staff.userId || staff.email || staff.id);
		}
		return Array.from(map.entries())
			.map(([id, name]) => ({ id, name }))
			.sort((a, b) => a.name.localeCompare(b.name));
	}, [staffUsers, fLabId]);

	const filtered = useMemo(() => {
		const term = q.trim().toLowerCase();

		const base = rows.filter(r => {
			const dateOk = inDateRangeDateOnly(r.apptAt, fDateFrom, fDateTo);
			const stOk = fStatus ? (r.status === fStatus) : true;
			const labOk = fLabId ? (r.labId === fLabId) : true;
			const tpaOk = fTpaId ? (r.vendorId === fTpaId) : true;
			const visitOk = fVisitType ? ((r.visitType || '') === fVisitType) : true;
			const staffOk = fAssignedToId ? ((r.assignedToId || '') === fAssignedToId) : true;

			const serviceType = String(r.serviceType || '').trim().toLowerCase();
			const requestedServiceType = fServiceType.trim().toLowerCase();
			const svcOk = !fServiceType || serviceType === requestedServiceType ||
				(requestedServiceType === 'outsource' && serviceType === 'others');

			const testText = (r.testSummary ?? formatTestCodes(r) ?? '').toUpperCase();
			const testOk = fTest ? testText.split(',').map(x => x.trim()).includes(fTest.toUpperCase()) : true;

			if (!(dateOk && stOk && labOk && tpaOk && visitOk && svcOk && staffOk && testOk)) return false;

			if (!term) return true;
			const haystack = [r.clientName, r.clientRef, r.phone, r.location, getAssignedStaffName(r)]
				.filter(Boolean)
				.map(s => String(s).toLowerCase());
			return haystack.some(s => s.includes(term));
		});

		const sorted = [...base].sort((a, b) => {
			const va = getSortVal(a, sortKey);
			const vb = getSortVal(b, sortKey);
			if (va === vb) return 0;
			const cmp = va > vb ? 1 : -1;
			return sortDir === 'asc' ? cmp : -cmp;
		});

		return sorted;
	}, [
		rows, q,
		sortKey, sortDir,
		fDateFrom, fDateTo, fStatus, fLabId,
		fTpaId, fVisitType, fServiceType, fAssignedToId, fTest,
		labs, vendors, insurers,
	]);
	const allFilteredRowsSelected = filtered.length > 0 && filtered.every((appointment) => bulkSelectedIds.includes(appointment.id));
	const someFilteredRowsSelected = filtered.some((appointment) => bulkSelectedIds.includes(appointment.id));

	useEffect(() => {
		if (selectAllCheckboxRef.current) {
			selectAllCheckboxRef.current.indeterminate = someFilteredRowsSelected && !allFilteredRowsSelected;
		}
	}, [allFilteredRowsSelected, someFilteredRowsSelected]);

	const extraTotal = useMemo(() => {
		return filtered.reduce((sum, r) => sum + money(r.extraChargeRs), 0);
	}, [filtered]);

	const testAmountTotal = useMemo(() => {
		return filtered.reduce((sum, r) => sum + money(r.testAmountRs), 0);
	}, [filtered]);

	const totalAmountTotal = useMemo(() => {
		return filtered.reduce((sum, r) => sum + getTotalAmount(r), 0);
	}, [filtered]);

	const trendData = useMemo(
		() => buildTrend(rows, { labId: fLabId, from: fDateFrom, to: fDateTo }),
		[rows, fLabId, fDateFrom, fDateTo],
	);

	function sortBy(k: TableSortKey) {
		if (k === sortKey) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
		else {
			setSortKey(k);
			setSortDir('asc');
		}
	}

	function buildAppointmentPayloadFromRow(row: Appointment, overrides?: Partial<Appointment>) {
		const merged = { ...row, ...overrides };

		return {
			apptAt: merged.apptAt,
			labId: merged.labId || null,
			vendorId: merged.vendorId || null,
			insuranceVendorId: merged.vendorId || null,
			insuranceCompanyId: merged.insuranceCompanyId || null,

			clientName: merged.clientName || null,
			clientRef: merged.clientRef || null,
			gender: merged.gender || null,
			age: merged.age != null ? Number(merged.age) : null,
			phone: merged.phone || null,

			visitType: merged.visitType || null,
			location: merged.location || null,
			status: merged.status || null,

			serviceType: merged.serviceType || null,
			paymentStatus: merged.paymentStatus || null,
			extraChargeRs: merged.extraChargeRs != null ? Number(merged.extraChargeRs) : null,
			testAmountRs: merged.testAmountRs != null ? Number(merged.testAmountRs) : null,

			paymentDate: merged.paymentDate || null,

			source: 'INSURANCE',
			notes: null,
		};
	}

	function beginInlineEdit(row: Appointment, field: InlineAmountField) {
		setSelectedRowId(row.id);
		setInlineEdit({
			rowId: row.id,
			field,
			value: row[field] != null ? String(row[field]) : '',
		});
		setFormOk(null);
	}

	function cancelInlineEdit() {
		setInlineEdit(null);
		setInlineSaving(false);
	}

	function beginStaffEdit(row: Appointment) {
		if (inlineEdit || staffSavingRowId) return;
		setSelectedRowId(row.id);
		setStaffEdit({ rowId: row.id, assignedToId: row.assignedToId || '' });
		setStaffEditError(null);
		setFormOk(null);
	}

	function cancelStaffEdit() {
		setStaffEdit(null);
		setStaffEditError(null);
	}

	async function saveAssignedStaff(row: Appointment, nextAssignedToId: string) {
		const currentAssignedToId = row.assignedToId || '';
		// An empty selection means explicitly remove the current assignment.
		if (nextAssignedToId === currentAssignedToId) {
			setStaffEdit(null);
			setStaffEditError(null);
			return;
		}

		setStaffEdit({ rowId: row.id, assignedToId: nextAssignedToId });
		setStaffEditError(null);
		setStaffSavingRowId(row.id);

		try {
			const res = await fetch('/api/appointments/outer-assignments', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					items: [{
						id: row.id,
						// null explicitly clears the assignment; a non-empty ID assigns/reassigns staff.
						assignedToId: nextAssignedToId || null,
					}],
				}),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error((data as any)?.error || 'Failed to update assigned staff');

			const selectedStaff = nextAssignedToId
				? staffOptions.find(user => user.id === nextAssignedToId)
				: undefined;
			setRows(previous => previous.map(item => {
				if (item.id !== row.id) return item;
				return {
					...item,
					assignedToId: nextAssignedToId || null,
					assignedAt: nextAssignedToId ? new Date().toISOString() : null,
					assignedTo: selectedStaff ? {
						id: selectedStaff.id,
						name: selectedStaff.name ?? null,
						userId: selectedStaff.userId ?? null,
						email: selectedStaff.email ?? null,
					} : null,
				};
			}));

			setStaffEdit(null);
			setStaffEditError(null);
			setFormOk(nextAssignedToId
				? `Assigned staff updated for ${row.clientName || 'appointment'}`
				: `Staff assignment removed for ${row.clientName || 'appointment'}`);
		} catch (error: any) {
			setStaffEdit({ rowId: row.id, assignedToId: row.assignedToId || '' });
			setStaffEditError(error?.message || 'Failed to update assigned staff');
		} finally {
			setStaffSavingRowId(null);
		}
	}

	async function saveInlineAmount() {
		if (!inlineEdit) return;

		const row = rows.find(r => r.id === inlineEdit.rowId);
		if (!row) {
			cancelInlineEdit();
			return;
		}

		const parsedValue = numberInputToNullable(inlineEdit.value);
		const patch: Partial<Appointment> =
			inlineEdit.field === 'extraChargeRs'
				? { extraChargeRs: parsedValue }
				: { testAmountRs: parsedValue };

		const payload = buildAppointmentPayloadFromRow(row, patch);

		try {
			setInlineSaving(true);

			const res = await fetch(`/api/appointments/${row.id}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error((data as any)?.error || 'Inline update failed');

			setRows(prev => prev.map(r => (
				r.id === row.id ? { ...r, ...patch } : r
			)));

			if (editingId === row.id) {
				if (inlineEdit.field === 'extraChargeRs') {
					setExtraChargeRs(parsedValue != null ? String(parsedValue) : '');
				} else {
					setTestAmountRs(parsedValue != null ? String(parsedValue) : '');
				}
			}

			setInlineEdit(null);
			setFormOk(
				inlineEdit.field === 'extraChargeRs'
					? 'Extra charge updated'
					: 'Test amount updated',
			);
		} catch (e: any) {
			setReqList([e?.message || 'Network error']);
			setReqOpen(true);
		} finally {
			setInlineSaving(false);
		}
	}

	const ALL_COLS = [
		{ key: 'date', label: 'Date' },
		{ key: 'lab', label: 'Lab' },
		{ key: 'tpa', label: 'TPA' },
		{ key: 'ins', label: 'Insurance' },
		{ key: 'assignedStaff', label: 'Assigned Staff' },
		{ key: 'status', label: 'Status' },
		{ key: 'client', label: 'Client' },
		{ key: 'proposal', label: 'Proposal' },
		{ key: 'mobile', label: 'Mobile' },
		{ key: 'visit', label: 'Visit' },
		{ key: 'location', label: 'Location' },
		{ key: 'gender', label: 'Gender' },
		{ key: 'age', label: 'Age' },
		{ key: 'serviceType', label: 'Service Type' },
		{ key: 'payment', label: 'Payment Status' },
		{ key: 'extra', label: 'Extra (Rs)' },
		{ key: 'testAmount', label: 'Test Amount (Rs)' },
		{ key: 'totalAmount', label: 'Total Amount (Rs)' },
		{ key: 'paymentDate', label: 'Payment Date' },
		{ key: 'tests', label: 'Tests' },
	] as const satisfies ReadonlyArray<{ key: ColKey; label: string }>;

	function getExportCellValue(a: Appointment, k: ColKey) {
		const lab = labs.find(l => l.id === a.labId);
		const vendor = (lab?.vendors?.find(v => v.id === a.vendorId)) || vendors.find(v => v.id === a.vendorId);
		const ins = insurers.find(i => i.id === a.insuranceCompanyId);
		const visitTypeLabel = a.visitType === 'CENTER' ? 'Center' : a.visitType === 'HOME' ? 'Home' : '';

		switch (k) {
			case 'date': return formatDateOnly(a.apptAt);
			case 'lab': return lab?.nickName ?? '';
			case 'tpa': return vendor?.tpaName ?? '';
			case 'ins': return ins?.nickName ?? '';
			case 'assignedStaff': return getAssignedStaffName(a);
			case 'status': return a.status ?? '';
			case 'client': return a.clientName ?? '';
			case 'proposal': return a.clientRef ?? '';
			case 'mobile': return a.phone ?? '';
			case 'visit': return visitTypeLabel;
			case 'location': return a.location ?? '';
			case 'gender': return a.gender ?? '';
			case 'age': return a.age != null ? String(a.age) : '';
			case 'serviceType': return a.serviceType ?? '';
			case 'payment': return a.paymentStatus ?? '';
			case 'extra': return a.extraChargeRs != null ? String(a.extraChargeRs) : '';
			case 'testAmount': return a.testAmountRs != null ? String(a.testAmountRs) : '';
			case 'totalAmount': return String(getTotalAmount(a));
			case 'paymentDate': return formatDateOnly(a.paymentDate);
			case 'tests': return a.testSummary ?? formatTestCodes(a);
			default: return '';
		}
	}

	async function exportFilteredToExcel(rowsToExport: Appointment[]) {
		if (!rowsToExport.length) {
			alert('No appointment records found to export.');
			return;
		}

		try {
			const ExcelJS = await import('exceljs');
			const FileSaverModule = await import('file-saver');
			const saveAs =
				(FileSaverModule as any).saveAs ||
				(FileSaverModule as any).default?.saveAs ||
				(FileSaverModule as any).default;

			if (typeof saveAs !== 'function') {
				throw new Error('file-saver saveAs import failed');
			}

			const workbook = new ExcelJS.Workbook();
			workbook.creator = 'LabPlux';
			workbook.created = new Date();

			const worksheet = workbook.addWorksheet(sanitizeWorksheetName('Appointments'));

			const exportCols = ALL_COLS.filter(c => visibleCols[c.key]);
			worksheet.columns = [
				{ header: 'S.No', key: 'serialNo', width: 10 },
				...exportCols.map(c => ({
					header: c.label,
					key: c.key,
					width: ['client', 'location', 'tests', 'assignedStaff'].includes(c.key) ? 24 : 18,
				})),
			];

			worksheet.mergeCells(1, 1, 1, Math.max(worksheet.columns.length, 1));
			worksheet.getCell('A1').value = 'Appointments (Filtered)';
			worksheet.getCell('A1').font = { bold: true, size: 16 };
			worksheet.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

			worksheet.getCell('A2').value = `Date Range: ${(fDateFrom || fDateTo) ? `${fDateFrom || '…'} → ${fDateTo || '…'}` : 'All dates'}`;
			worksheet.getCell('A3').value = `Lab: ${fLabId ? (labs.find(l => l.id === fLabId)?.name || '') : 'All Labs'} | Status: ${fStatus || 'All'}`;
			worksheet.getCell('A4').value = `TPA: ${fTpaId ? (vendors.find(v => v.id === fTpaId)?.tpaName || '') : 'All'} | Visit: ${fVisitType ? (fVisitType === 'CENTER' ? 'Center' : 'Home') : 'All'} | Service Type: ${fServiceType || 'All'}`;
			worksheet.getCell('A5').value = `Assigned Staff: ${fAssignedToId ? (assignedStaffOptions.find(s => s.id === fAssignedToId)?.name || '') : 'All'} | Test: ${fTest || 'All'} | Search: ${q.trim() || '—'} | Rows: ${rowsToExport.length}`;

			const headerRowNumber = 7;
			const headerRow = worksheet.getRow(headerRowNumber);
			headerRow.values = ['S.No', ...exportCols.map(c => c.label)];
			headerRow.font = { bold: true };
			headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
			headerRow.height = 22;

			for (let i = 1; i <= worksheet.columns.length; i++) {
				const cell = headerRow.getCell(i);
				cell.fill = {
					type: 'pattern',
					pattern: 'solid',
					fgColor: { argb: 'FFE8F5E9' },
				};
				cell.border = {
					top: { style: 'thin' },
					left: { style: 'thin' },
					bottom: { style: 'thin' },
					right: { style: 'thin' },
				};
			}

			let currentRow = headerRowNumber + 1;

			rowsToExport.forEach((row, index) => {
				const values = [index + 1, ...exportCols.map(c => getExportCellValue(row, c.key))];
				const excelRow = worksheet.getRow(currentRow);
				excelRow.values = values;

				for (let i = 1; i <= worksheet.columns.length; i++) {
					const cell = excelRow.getCell(i);
					cell.border = {
						top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
						left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
						bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
						right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
					};
					cell.alignment = { vertical: 'middle' };
				}

				currentRow++;
			});

			worksheet.views = [{ state: 'frozen', ySplit: headerRowNumber }];

			const buffer = await workbook.xlsx.writeBuffer();
			const fileName = `appointments_${new Date().toISOString().slice(0, 10)}.xlsx`;

			saveAs(
				new Blob([buffer], {
					type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
				}),
				fileName,
			);
		} catch (error: any) {
			console.error(error);
			alert(error?.message || 'Failed to export Excel file');
		}
	}

	function exportFilteredToPdf(rowsToExport: Appointment[]) {
		const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

		const labName = fLabId ? (labs.find(l => l.id === fLabId)?.name || '') : 'All Labs';
		const statusText = fStatus || 'All';
		const dateText = (fDateFrom || fDateTo) ? `${fDateFrom || '…'} → ${fDateTo || '…'}` : 'All dates';
		const searchText = q.trim() || '—';
		const tpaName = fTpaId ? (vendors.find(v => v.id === fTpaId)?.tpaName || '') : 'All';
		const visitText = fVisitType ? (fVisitType === 'CENTER' ? 'Center' : 'Home') : 'All';
		const svcText = fServiceType || 'All';
		const staffText = fAssignedToId
			? (assignedStaffOptions.find(s => s.id === fAssignedToId)?.name || '')
			: 'All';

		doc.setFontSize(14);
		doc.text('Appointments (Filtered)', 40, 40);

		doc.setFontSize(10);
		doc.text(`Date range: ${dateText}`, 40, 60);
		doc.text(`Lab: ${labName}    Status: ${statusText}`, 40, 75);
		doc.text(`TPA: ${tpaName}    Visit: ${visitText}    Service Type: ${svcText}`, 40, 90);
		doc.text(`Assigned Staff: ${staffText}    Test: ${fTest || 'All'}`, 40, 105);
		doc.text(`Search (Client/Proposal/Mobile/Staff): ${searchText}`, 40, 120);
		doc.text(`Rows: ${rowsToExport.length}`, 40, 135);

		const cols = ALL_COLS.filter(c => visibleCols[c.key]);
		const statusColIndex = cols.findIndex(c => c.key === 'status');

		const head = [['S.No', ...cols.map(c => c.label)]];
		const body = rowsToExport.map((a, index) => [index + 1, ...cols.map(c => getExportCellValue(a, c.key))]);

		autoTable(doc, {
			startY: 155,
			head,
			body,
			styles: {
				fontSize: 8,
				cellPadding: 4,
				valign: 'middle',
			},
			headStyles: {
				fontSize: 8,
				fillColor: [18, 225, 147],
				textColor: [41, 51, 63],
				lineColor: [109, 113, 119],
				lineWidth: 0.5,
				fontStyle: 'bold',
			},
			bodyStyles: {
				lineColor: [129, 131, 135],
				lineWidth: 0.75,
			},
			theme: 'grid',
			didParseCell: (data) => {
				if (
					data.section === 'body' &&
					statusColIndex >= 0 &&
					data.column.index === statusColIndex + 1
				) {
					const statusTextValue = String(data.cell.raw || '').trim();
					const style = statusPdfStyle(statusTextValue);

					data.cell.styles.fillColor = style.fillColor;
					data.cell.styles.textColor = style.textColor;
					data.cell.styles.fontStyle = 'bold';
					data.cell.styles.halign = 'center';
					data.cell.styles.valign = 'middle';
				}
			},
		});

		const fileName = `appointments_${new Date().toISOString().slice(0, 10)}.pdf`;
		doc.save(fileName);
	}

	// Export Local and Outer Home Visit Appointment Schedule to Excel
	async function exportScheduleToExcel(sourceRows: Appointment[]) {
		const scheduleRows = sourceRows.filter(r => {
			const serviceType = (r.serviceType || '').trim().toLowerCase();
			return ['outer', 'local'].includes(serviceType) &&
				(r.visitType || '').trim().toUpperCase() === 'HOME';
		});

		if (!scheduleRows.length) {
			alert('No Local or Outer Home Visit appointments found to export. Check that your filters include Local or Outer service type and Home visits.');
			return;
		}

		try {
			const ExcelJS = await import('exceljs');
			const FileSaverModule = await import('file-saver');
			const saveAs =
				(FileSaverModule as any).saveAs ||
				(FileSaverModule as any).default?.saveAs ||
				(FileSaverModule as any).default;

			if (typeof saveAs !== 'function') throw new Error('file-saver saveAs import failed');

			// Determine lab label for title (mirrors "DC" suffix in screenshot)
			const selectedLab = fLabId ? labs.find(l => l.id === fLabId) : null;
			const labLabel = selectedLab
				? (selectedLab.nickName || selectedLab.labCode || selectedLab.name)
				: 'All Labs';

			// Scheduled date label: use date filter range or today
			const scheduledDateLabel =
				fDateFrom && fDateTo && fDateFrom === fDateTo
					? fDateFrom
					: fDateFrom && fDateTo
						? `${fDateFrom} to ${fDateTo}`
						: fDateFrom || fDateTo || formatDateOnly(new Date().toISOString());

			const workbook = new ExcelJS.Workbook();
			workbook.creator = 'LabPlux';
			workbook.created = new Date();

			const ws = workbook.addWorksheet(sanitizeWorksheetName('Home Visit Schedule'));

			// Schedule columns (matching screenshot layout)
			const SCHED_COLS = [
				{ key: 'sno',    header: 'S.No',          width: 6 },
				{ key: 'apptAt', header: 'App.Date',       width: 14 },
				{ key: 'client', header: 'Client Name',    width: 26 },
				{ key: 'ins',    header: 'INS Name',       width: 14 },
				{ key: 'tpa',    header: 'TPA',            width: 12 },
				{ key: 'mobile', header: 'Mobile Number',  width: 16 },
				{ key: 'gender', header: 'Gender\n(F/M)',  width: 10 },
				{ key: 'test',   header: 'Test',           width: 18 },
				{ key: 'loc',    header: 'Location',       width: 24 },
				{ key: 'time',   header: 'Time',           width: 10 },
				{ key: 'status', header: 'Status',         width: 16 },
				{ key: 'remark', header: 'Remarks',        width: 20 },
			];

			ws.columns = SCHED_COLS.map(c => ({ key: c.key, width: c.width }));
			const totalCols = SCHED_COLS.length; // 12

			// ── Row 1: Title (merged across all columns) ──────────────────────
			ws.mergeCells(1, 1, 1, totalCols);
			const titleCell = ws.getCell('A1');
			titleCell.value = `LOCAL / OUTER HOME VISIT APPOINTMENT SCHEDULE – ${labLabel}`;
			titleCell.font = { bold: true, size: 13 };
			titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
			titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
			ws.getRow(1).height = 24;

			// ── Row 2: Scheduled Date (left) | Status legend (right, merged) ─
			ws.getCell('A2').value = `Sheduled Date: ${scheduledDateLabel}`;
			ws.getCell('A2').font = { bold: false, size: 10 };
			// Merge cols 7–12 for the status legend on the right
			ws.mergeCells(2, 7, 2, totalCols);
			const legendCell = ws.getCell(2, 7);
			legendCell.value = 'Status: Fixed (F) / Not Fixed (NF)/ Cancelled(C)\n/ Rescheduled®';
			legendCell.font = { size: 9 };
			legendCell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
			ws.getRow(2).height = 28;

			// ── Row 3: empty spacer ────────────────────────────────────────────
			ws.getRow(3).height = 6;

			// ── Row 4: Column headers ─────────────────────────────────────────
			const headerRowNum = 4;
			const headerRow = ws.getRow(headerRowNum);
			headerRow.values = ['', ...SCHED_COLS.map(c => c.header)]; // offset by 1 for col index
			// Re-assign properly using cell index
			SCHED_COLS.forEach((c, idx) => {
				const cell = headerRow.getCell(idx + 1);
				cell.value = c.header;
				cell.font = { bold: true, size: 10 };
				cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
				cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } }; // dark blue
				cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
				cell.border = {
					top: { style: 'thin', color: { argb: 'FF000000' } },
					left: { style: 'thin', color: { argb: 'FF000000' } },
					bottom: { style: 'thin', color: { argb: 'FF000000' } },
					right: { style: 'thin', color: { argb: 'FF000000' } },
				};
			});
			headerRow.height = 32;

			// ── Rows 5+: Data rows ────────────────────────────────────────────
			let dataRowNum = headerRowNum + 1;

			// Alternating row fill colors (light blue / white like screenshot)
			const fillLight = 'FFD9E1F2';  // light blue
			const fillWhite = 'FFFFFFFF';

			for (let i = 0; i < scheduleRows.length; i++) {
				const a = scheduleRows[i];
				const lab = labs.find(l => l.id === a.labId);
				const vendor = (lab?.vendors?.find(v => v.id === a.vendorId)) || vendors.find(v => v.id === a.vendorId);
				const ins = insurers.find(ins => ins.id === a.insuranceCompanyId);

				const testCode = a.testSummary ?? formatTestCodes(a);
				// Gender abbreviation: Male→M, Female→F, else as-is
				const genderAbbr =
					(a.gender || '').trim().toLowerCase() === 'male' ? 'M' :
					(a.gender || '').trim().toLowerCase() === 'female' ? 'F' :
					(a.gender || '');

				const rowData = [
					i + 1,                               // S.No
					formatDateOnly(a.apptAt),            // App.Date
					a.clientName ?? '',                  // Client Name
					ins?.nickName ?? '',                 // INS Name
					vendor?.nickName ?? '',              // TPA nickname only
					a.phone ?? '',                       // Mobile Number
					genderAbbr,                          // Gender (F/M)
					testCode,                            // Test
					a.location ?? '',                    // Location
					'',                                  // Time (blank)
					'',                                  // Status (blank – filled manually)
					'',                                  // Remarks (blank)
				];

				const dataRow = ws.getRow(dataRowNum);
				dataRow.values = rowData;
				dataRow.height = 18;

				const bgArgb = i % 2 === 0 ? fillWhite : fillLight;

				SCHED_COLS.forEach((_, colIdx) => {
					const cell = dataRow.getCell(colIdx + 1);
					cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
					cell.font = { size: 10 };
					cell.alignment = {
						vertical: 'middle',
						horizontal: colIdx === 0 ? 'center' :   // S.No centered
							colIdx === 6 ? 'center' :            // Gender centered
							'left',
					};
					cell.border = {
						top: { style: 'thin', color: { argb: 'FFB0B0B0' } },
						left: { style: 'thin', color: { argb: 'FFB0B0B0' } },
						bottom: { style: 'thin', color: { argb: 'FFB0B0B0' } },
						right: { style: 'thin', color: { argb: 'FFB0B0B0' } },
					};
				});

				dataRowNum++;
			}

			// ── Total / summary row ───────────────────────────────────────────
			const totalRowNum = dataRowNum;
			const totalRow = ws.getRow(totalRowNum);

			// Count by status
			const fixed = scheduleRows.filter(r => (r.status || '').trim().toLowerCase() === 'confirmed').length;
			const notFixed = scheduleRows.filter(r => ['tbi', 'not responding', 'need confirmation'].includes((r.status || '').trim().toLowerCase())).length;
			const cancelled = scheduleRows.filter(r => (r.status || '').trim().toLowerCase() === 'cancelled').length;
			const rescheduled = scheduleRows.filter(r => (r.status || '').trim().toLowerCase() === 'rescheduled').length;

			// Merge columns 1–6 for the summary text
			ws.mergeCells(totalRowNum, 1, totalRowNum, totalCols);
			const summaryCell = ws.getCell(totalRowNum, 1);
			summaryCell.value = `Total: ${scheduleRows.length}     Fixed: ${fixed}     Not Fixed: ${notFixed}     Cancelled: ${cancelled}     Rescheduled: ${rescheduled}`;
			summaryCell.font = { bold: true, size: 10 };
			summaryCell.alignment = { horizontal: 'left', vertical: 'middle' };
			summaryCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } }; // light green
			summaryCell.border = {
				top: { style: 'medium', color: { argb: 'FF000000' } },
				left: { style: 'thin', color: { argb: 'FF000000' } },
				bottom: { style: 'thin', color: { argb: 'FF000000' } },
				right: { style: 'thin', color: { argb: 'FF000000' } },
			};
			totalRow.height = 20;

			// Freeze header row
			ws.views = [{ state: 'frozen', ySplit: headerRowNum }];

			const buffer = await workbook.xlsx.writeBuffer();
			const today = formatDateOnly(new Date().toISOString());
			const safeLabel = labLabel.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 20);
			const fileName = `home_visit_schedule_${safeLabel}_${today}.xlsx`;

			saveAs(
				new Blob([buffer], {
					type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
				}),
				fileName,
			);
		} catch (error: any) {
			console.error(error);
			alert(error?.message || 'Failed to export Schedule Excel file');
		}
	}
	// ─────────────────────────────────────────────────────────────────────────

	function toggleBulkAppointment(id: string) {
		setBulkSelectedIds((current) => current.includes(id)
			? current.filter((selectedId) => selectedId !== id)
			: [...current, id]);
	}

	function openBulkStatusDialog() {
		setBulkStatus(STATUS_OPTS[0]);
		setBulkStatusError(null);
		setBulkStatusResult(null);
		setBulkStatusOpen(true);
	}

	async function applyBulkStatus() {
		if (!bulkSelectedIds.length || !bulkStatus || bulkStatusSaving) return;
		setBulkStatusSaving(true);
		setBulkStatusError(null);
		try {
			const response = await fetch('/api/appointments/bulk-status', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ appointmentIds: bulkSelectedIds, status: bulkStatus }),
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(result?.error || 'Bulk status update failed.');

			const updatedIds = Array.isArray(result?.updatedIds) ? result.updatedIds as string[] : [];
			const failures = Array.isArray(result?.failures) ? result.failures : [];
			setRows((current) => current.map((appointment) => (
				updatedIds.includes(appointment.id) ? { ...appointment, status: bulkStatus } : appointment
			)));
			setBulkStatusResult({
				updatedCount: Number(result?.updatedCount) || 0,
				failureCount: Number(result?.failureCount) || 0,
				failures,
			});

			if (failures.length) {
				setBulkSelectedIds(failures.map((failure: { id: string }) => failure.id));
			} else {
				setBulkSelectedIds([]);
				setBulkStatusOpen(false);
				setFormOk(`Status changed to ${bulkStatus} for ${updatedIds.length} appointment${updatedIds.length === 1 ? '' : 's'}.`);
			}
			await load();
		} catch (error: any) {
			setBulkStatusError(error?.message || 'Could not update appointment statuses.');
		} finally {
			setBulkStatusSaving(false);
		}
	}

	async function onDelete() {
		if (!selectedRowId) return;
		setDelLoading(true);
		setDelErr(null);
		try {
			const res = await fetch(`/api/appointments/${selectedRowId}`, { method: 'DELETE' });
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error((data as any)?.error || 'Delete failed');
			setDelOpen(false);
			setSelectedRowId(null);
			await load();
			setFormOk('Deleted');
		} catch (e: any) {
			setDelErr(e?.message || 'Network error');
		} finally {
			setDelLoading(false);
		}
	}

	async function handleSaveTests() {
		let apptId = selectedRowId || editingId;

		try {
			if (pendingCreate && !apptId) {
				const missing = validateRequiredFields();
				if (missing.length) {
					const ordered = [
						'Lab Name',
						'Client Name',
						'Client ID / Proposal No',
						'Gender',
						'Service Type',
						'Travel/OS Amt (Rs)',
					];
					const display = ordered.filter(x => missing.includes(x));
					setReqList(display.length ? display : missing);
					setReqOpen(true);

					if (missing.includes('Travel/OS Amt (Rs)')) setTimeout(() => extraRef.current?.focus(), 0);
					return;
				}

				const payload = {
					apptAt,
					labId,
					vendorId: vendorId || null,
					insuranceVendorId: vendorId || null,
					insuranceCompanyId: insuranceCompanyId || null,

					clientName: clientName || null,
					clientRef: clientRef || null,
					gender: gender || null,
					age: age ? Number(age) : null,
					phone: phone || null,

					visitType,
					location: location || null,
					status,

					serviceType: serviceType || null,
					paymentStatus,
					extraChargeRs: extraChargeRs ? Number(extraChargeRs) : null,
					testAmountRs: testAmountRs ? Number(testAmountRs) : null,
					paymentDate: paymentDate ? `${paymentDate}T00:00:00` : null,

					source: 'INSURANCE',
					notes: null,
				};

				const createRes = await fetch('/api/appointments', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(payload),
				});
				const created = await createRes.json().catch(() => ({} as any));
				if (!createRes.ok || !created?.id) {
					setReqList([created?.error || 'Could not create appointment']);
					setReqOpen(true);
					return;
				}

				apptId = created.id;
				setSelectedRowId(apptId);
				setEditingId(apptId);
			}

			if (!apptId) {
				setReqList(['Please select an appointment row before saving tests.']);
				setReqOpen(true);
				return;
			}

			const testsPayload = { bloodTest, urineTest, ecg, tmt, twoDEcho, usgScan, applicationForm };

			const res = await fetch(`/api/appointments/${apptId}/tests`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(testsPayload),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error((data as any)?.error || 'Save tests failed');

			setTestsOpen(false);
			await load();

			if (pendingCreate) {
				setPendingCreate(false);
				setFormOk('Created!');
				resetForm();
			} else {
				setFormOk('Tests saved');
			}
		} catch (e: any) {
			setReqList([e?.message || 'Network error']);
			setReqOpen(true);
		}
	}

	const SortTh = ({ k, label, align = 'left' }: { k: TableSortKey; label: string; align?: 'left' | 'right' }) => {
		const active = sortKey === k;
		return (
			<th
				className={`px-3 py-2 text-${align} text-sm font-semibold text-gray-700 cursor-pointer select-none whitespace-nowrap`}
				onClick={() => sortBy(k)}
				title={`Sort by ${label}`}
			>
				<div className="inline-flex items-center gap-1">
					<span>{label}</span>
					{active ? (sortDir === 'asc' ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />) : null}
				</div>
			</th>
		);
	};

	function renderInlineEditableAmountCell(
		row: Appointment,
		field: InlineAmountField,
		align: 'right' | 'left' = 'right',
	) {
		const isEditing = inlineEdit?.rowId === row.id && inlineEdit?.field === field;
		const displayValue = row[field] ?? '';

		if (isEditing) {
			return (
				<td
					className={`px-3 py-2 text-sm ${align === 'right' ? 'text-right' : ''}`}
					onClick={(e) => e.stopPropagation()}
					onDoubleClick={(e) => e.stopPropagation()}
					onMouseDown={(e) => {
						e.stopPropagation();
						setSelectedRowId(row.id);
					}}
				>
					<input
						autoFocus
						type="number"
						min={0}
						step="any"
						value={inlineEdit.value}
						onChange={(e) => setInlineEdit(prev => prev ? { ...prev, value: e.target.value } : prev)}
						onKeyDown={(e) => {
							e.stopPropagation();
							if (e.key === 'Enter') {
								e.preventDefault();
								void saveInlineAmount();
							}
							if (e.key === 'Escape') {
								e.preventDefault();
								cancelInlineEdit();
							}
						}}
						onBlur={() => cancelInlineEdit()}
						disabled={inlineSaving}
						className="w-28 rounded border px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-brand/50 focus:border-brand disabled:bg-gray-100"
					/>
				</td>
			);
		}

		return (
			<td
				className={`px-3 py-2 text-sm ${align === 'right' ? 'text-right' : ''} ${inlineSaving ? 'opacity-70' : ''}`}
				title="Double click to edit, press Enter to save"
				onMouseDown={(e) => {
					e.stopPropagation();
					setSelectedRowId(row.id);
				}}
				onClick={(e) => e.stopPropagation()}
				onDoubleClick={(e) => {
					e.stopPropagation();
					beginInlineEdit(row, field);
				}}
			>
				<span className="inline-block min-w-[50px] rounded px-1 hover:bg-yellow-50">
					{displayValue}
				</span>
			</td>
		);
	}

	const isOuter = (serviceType || '').trim().toLowerCase() === 'outer';
	const extraMissingForOuter = isOuter && (!extraChargeRs || Number(extraChargeRs) <= 0);

	return (
		<div className="mx-auto w-full max-w-[1600px] px-4 space-y-6">
			<div className="rounded-xl border bg-white px-5 py-4 shadow-sm flex items-center gap-3">
				<div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand-600">
					<CalendarPlus className="h-5 w-5" />
				</div>
				<h1 className="text-2xl md:text-3xl font-bold tracking-tight">Appointment Management</h1>
			</div>

			<div className="rounded-xl border bg-white shadow-sm">
				<div className="flex items-center justify-between p-4">
					<h2 className="text-base font-semibold">{editingId ? 'Update Appointment' : 'New Appointment'}</h2>
					<button onClick={resetForm} className="text-sm text-gray-600 hover:underline">Clear</button>
				</div>

				{formOk && <div className="px-4 -mt-2 text-sm text-green-600">{formOk}</div>}

				<form onSubmit={onSubmit}>
					<div className="grid grid-cols-1 md:grid-cols-12 gap-3 px-4 pb-2">
						<div className="md:col-span-3">
							<label className="block text-sm mb-1">Appointment Date</label>
							<input
								type="datetime-local"
								value={apptAt}
								onChange={(e) => setApptAt(e.target.value)}
								className="w-full rounded px-3 py-2 border focus:outline-none focus:ring-2 focus:ring-brand/50 focus:border-brand"
							/>
						</div>
						<div className="md:col-span-3">
							<label className="block text-sm mb-1">Lab Name</label>
							<select className="w-full border rounded px-3 py-2" value={labId} onChange={(e) => setLabId(e.target.value)}>
								<option value="">Select Lab</option>
								{labs.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
							</select>
						</div>
						<div className="md:col-span-3">
							<label className="block text-sm mb-1">TPA Name</label>
							<select
								className="w-full border rounded px-3 py-2"
								value={vendorId}
								onChange={(e) => setVendorId(e.target.value)}
								disabled={!labId}
							>
								<option value="">{labId ? 'Select TPA' : 'Select a Lab first'}</option>
								{(labs.find(x => x.id === labId)?.vendors?.length ? labs.find(x => x.id === labId)?.vendors! : vendors)
									.map(v => <option key={v.id} value={v.id}>{v.tpaName}</option>)}
							</select>
						</div>
						<div className="md:col-span-3">
							<label className="block text-sm mb-1">Insurance Name</label>
							<select
								className="w-full border rounded px-3 py-2"
								value={insuranceCompanyId}
								onChange={(e) => setInsuranceCompanyId(e.target.value)}
							>
								<option value="">Select Insurance</option>
								{insurers.map(ins => <option key={ins.id} value={ins.id}>{ins.name}</option>)}
							</select>
						</div>
					</div>

					<div className="grid grid-cols-1 md:grid-cols-12 gap-3 px-4 py-2">
						<div className="md:col-span-3">
							<label className="block text-sm mb-1">Client Name</label>
							<input className="w-full border rounded px-3 py-2" value={clientName} onChange={(e) => setClientName(e.target.value)} />
						</div>
						<div className="md:col-span-3">
							<label className="block text-sm mb-1">Client ID / Proposal No</label>
							<input className="w-full border rounded px-3 py-2" value={clientRef} onChange={(e) => setClientRef(e.target.value)} />
						</div>
						<div className="md:col-span-2">
							<label className="block text-sm mb-1">Status</label>
							<select className="w-full border rounded px-3 py-2" value={status} onChange={(e) => setStatus(e.target.value)}>
								{STATUS_OPTS.map(s => <option key={s} value={s}>{s}</option>)}
							</select>
						</div>
						<div className="md:col-span-2">
							<label htmlFor="visitType" className="block text-sm mb-1">Type of Visit</label>
							<select
								id="visitType"
								className="w-full border rounded px-3 py-2"
								value={visitType}
								onChange={(e) => setVisitType(e.target.value)}
							>
								{VISIT_TYPE_OPTS.map(v => <option key={v.value} value={v.value}>{v.label}</option>)}
							</select>
						</div>
						<div className="md:col-span-2">
							<label className="block text-sm mb-1">Location</label>
							<input className="w-full border rounded px-3 py-2" value={location} onChange={(e) => setLocation(e.target.value)} />
						</div>
					</div>

					<div className="grid grid-cols-1 md:grid-cols-[110px_80px_150px_160px_135px_130px_140px_150px_auto] gap-3 px-4 py-2 items-end">
						<div>
							<label className="block text-sm mb-1">Gender</label>
							<select className="w-full border rounded px-2 py-2 text-sm" value={gender} onChange={(e) => setGender(e.target.value)}>
								<option value="">-- Select --</option>
								{GENDER_OPTS.map(g => <option key={g} value={g}>{g}</option>)}
							</select>
						</div>
						<div>
							<label className="block text-sm mb-1">Age</label>
							<input type="number" min={0} className="w-full border rounded px-3 py-2" value={age} onChange={(e) => setAge(e.target.value)} />
						</div>
						<div>
							<label className="block text-sm mb-1">Mobile No</label>
							<input
								type="tel"
								inputMode="numeric"
								pattern="[0-9]*"
								className="w-full border rounded px-3 py-2"
								value={phone}
								onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
								aria-label="Mobile number (digits only)"
							/>
						</div>
						<div>
							<label className="block text-sm mb-1">Service Type</label>
							<select className="w-full border rounded px-2 py-2 text-sm" value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
								<option value="">-- Select --</option>
								{SERVICE_TYPE_OPTS.map(s => <option key={s} value={s}>{s}</option>)}
							</select>
						</div>
						<div>
							<label className="block text-sm mb-1">Payment Status</label>
							<select className="w-full border rounded px-2 py-2 text-sm" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)}>
								{PAYMENT_STATUS_OPTS.map(s => <option key={s} value={s}>{s}</option>)}
							</select>
						</div>

						<div>
							<label className="block text-sm mb-1">
								Travel/OS Amt (Rs) {isOuter ? <span className="text-red-600">*</span> : null}
							</label>
							<input
								ref={extraRef}
								type="number"
								min={0}
								className={[
									'w-full border rounded px-3 py-2',
									extraMissingForOuter ? 'border-red-500 focus:ring-red-200 focus:border-red-500' : '',
								].join(' ')}
								value={extraChargeRs}
								onChange={(e) => setExtraChargeRs(e.target.value)}
								placeholder={isOuter ? 'Required for Outer' : ''}
							/>
						</div>

						<div>
							<label className="block text-sm mb-1">Test Amount (Rs)</label>
							<input
								type="number"
								min={0}
								className="w-full border rounded px-3 py-2"
								value={testAmountRs}
								onChange={(e) => setTestAmountRs(e.target.value)}
								placeholder="0"
							/>
						</div>

						<div>
							<label className="block text-sm mb-1">Payment Date</label>
							<input type="date" className="w-full border rounded px-3 py-2" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
						</div>
					</div>

					<div className="px-3 pb-3 py-2">
						<div className="flex gap-2">
							<button className="rounded bg-brand text-white px-4 py-2">
								{editingId ? 'Update' : 'Create'}
							</button>
							<button type="button" className="rounded border px-4 py-2" onClick={resetForm}>Reset</button>
						</div>

						{!editingId && (
							<div className="mt-2 text-xs text-gray-500">
								Note: When you click <b>Create</b>, Test Details popup will open to avoid missing test info.
							</div>
						)}
					</div>
				</form>
			</div>

			<div className="rounded-xl border bg-white p-4 shadow-sm">
				<div className="rounded-l border bg-white p-4 shadow-sm">
					<div className="w-full flex flex-wrap items-end justify-center gap-3">
						<div className="relative">
							<label className="block text-xs text-gray-600 mb-1">Search</label>
							<div>
								<Search className="h-4 w-4 absolute left-3 top-[34px] text-gray-400" />
								<input
									placeholder="Client, Proposal, Mobile, Location, Staff…"
									className="pl-9 pr-3 py-2 border rounded w-72"
									value={q}
									onChange={(e) => setQ(e.target.value)}
								/>
							</div>
						</div>

						<div>
							<label className="block text-xs text-gray-600 mb-1">Lab</label>
							<select
								className="border rounded px-3 py-2 min-w-[220px]"
								value={fLabId}
								onChange={(e) => setFLabId(e.target.value)}
							>
								<option value="">All Labs</option>
								{labs.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
							</select>
						</div>

						<div>
							<label className="block text-xs text-gray-600 mb-1">TPA</label>
							<select
								className="border rounded px-3 py-2 min-w-[220px]"
								value={fTpaId}
								onChange={(e) => setFTpaId(e.target.value)}
							>
								<option value="">All TPA</option>
								{vendors.map(v => <option key={v.id} value={v.id}>{v.tpaName}</option>)}
							</select>
						</div>

						<div>
							<label className="block text-xs text-gray-600 mb-1">Assigned Staff</label>
							<select
								className="border rounded px-3 py-2 min-w-[220px]"
								value={fAssignedToId}
								onChange={(e) => setFAssignedToId(e.target.value)}
							>
								<option value="">All Staff</option>
								{assignedStaffOptions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
							</select>
						</div>

						<div>
							<label className="block text-xs text-gray-600 mb-1">Visit Type</label>
							<select
								className="border rounded px-3 py-2 min-w-[160px]"
								value={fVisitType}
								onChange={(e) => setFVisitType(e.target.value)}
							>
								<option value="">All</option>
								{VISIT_TYPE_OPTS.map(v => <option key={v.value} value={v.value}>{v.label}</option>)}
							</select>
						</div>

						<div>
							<label className="block text-xs text-gray-600 mb-1">Service Type</label>
							<select
								className="border rounded px-3 py-2 min-w-[160px]"
								value={fServiceType}
								onChange={(e) => setFServiceType(e.target.value)}
							>
								<option value="">All</option>
								{SERVICE_TYPE_OPTS.map(s => <option key={s} value={s}>{s}</option>)}
							</select>
						</div>

						<div>
							<label className="block text-xs text-gray-600 mb-1">Test</label>
							<select
								className="border rounded px-3 py-2 min-w-[140px]"
								value={fTest}
								onChange={(e) => setFTest(e.target.value)}
							>
								{TEST_FILTER_OPTS.map(opt => (
									<option key={opt.value || 'ALL'} value={opt.value}>{opt.label}</option>
								))}
							</select>
						</div>

						<DateRangeDropdown
							rangeOpen={rangeOpen}
							setRangeOpen={setRangeOpen}
							fDateFrom={fDateFrom}
							fDateTo={fDateTo}
							setFDateFrom={setFDateFrom}
							setFDateTo={setFDateTo}
							rangeRef={rangeRef}
						/>

						<div>
							<label className="block text-xs text-gray-600 mb-1">Status</label>
							<select className="border rounded px-3 py-2 min-w-[200px]" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
								<option value="">All</option>
								{STATUS_OPTS.map(s => <option key={s} value={s}>{s}</option>)}
							</select>
						</div>

						<ColumnsDropdown
							colsOpen={colsOpen}
							setColsOpen={setColsOpen}
							colsRef={colsRef}
							visibleCols={visibleCols}
							toggleCol={toggleCol}
						/>
					</div>
				</div>

				<div className="flex items-center justify-between px-1 pb-2">
					<div className="text-sm text-gray-600">
						{canBulkChangeStatus && bulkSelectedIds.length > 0
							? `${bulkSelectedIds.length} appointment${bulkSelectedIds.length === 1 ? '' : 's'} selected`
							: selectedRowId ? '1 row selected' : ''}
						{inlineEdit ? ' • Inline edit mode' : ''}
					</div>

					<div className="flex items-center gap-2">
						{canBulkChangeStatus && (
							<>
								<button
									type="button"
									className="inline-flex items-center gap-2 rounded border border-blue-300 bg-blue-50 px-3 py-1.5 text-sm text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
									onClick={openBulkStatusDialog}
									disabled={bulkSelectedIds.length < 2 || bulkStatusSaving}
									title={bulkSelectedIds.length < 2 ? 'Select at least two appointments to change status' : 'Change status for selected appointments'}
								>
									<ListChecks className="h-4 w-4" />
									Bulk Status
								</button>
								{bulkSelectedIds.length > 0 && (
									<button type="button" className="rounded border px-3 py-1.5 text-sm hover:bg-gray-50" onClick={() => setBulkSelectedIds([])}>
										Clear selection
									</button>
								)}
							</>
						)}
						<button
							type="button"
							className="inline-flex items-center gap-2 rounded border px-3 py-1.5 text-sm hover:bg-gray-50"
							onClick={() => exportFilteredToExcel(filtered)}
							title="Export filtered rows to Excel"
						>
							<FileDown className="h-4 w-4" />
							Export Excel
						</button>

						<button
							type="button"
							className="inline-flex items-center gap-2 rounded border px-3 py-1.5 text-sm hover:bg-gray-50"
							onClick={() => exportFilteredToPdf(filtered)}
							title="Export filtered rows to PDF"
						>
							<FileDown className="h-4 w-4" />
							Export PDF
						</button>

						{/* ── NEW: Schedule Export button ────────────────────────── */}
						<button
							type="button"
							className="inline-flex items-center gap-2 rounded border border-blue-300 bg-blue-50 px-3 py-1.5 text-sm text-blue-700 hover:bg-blue-100"
							onClick={() => exportScheduleToExcel(filtered)}
							title="Export Local and Outer Home Visit appointments"
						>
							<FileDown className="h-4 w-4" />
							Export Schedule
						</button>
						{/* ─────────────────────────────────────────────────────── */}

						{selectedRowId && (
							<>
								<button
									type="button"
									className="inline-flex items-center gap-2 rounded border px-3 py-1.5 text-sm hover:bg-gray-50"
									onClick={() => window.open(`/appointments/receipt/${selectedRowId}`, '_blank', 'noopener')}
									title="Print / Save Receipt"
								>
									Print
								</button>

								<button
									type="button"
									className="inline-flex items-center gap-2 rounded border px-3 py-1.5 text-sm hover:bg-gray-50"
									onClick={() => { setPendingCreate(false); setTestsOpen(true); }}
									title="Add test details"
								>
									Tests
								</button>

								<button
									type="button"
									className="inline-flex items-center gap-2 rounded border px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
									onClick={() => { setDelErr(null); setDelOpen(true); }}
									title="Delete (soft delete)"
								>
									<Trash2 className="h-4 w-4" />
									Delete
								</button>
							</>
						)}
					</div>
				</div>

				<div className="w-full overflow-x-auto">
					<div className="max-h-[560px] overflow-y-auto">
						<table className="w-full min-w-[1500px] border rounded">
							<thead className="sticky top-0 z-10 bg-white">
								<tr>
									{canBulkChangeStatus && (
										<th className="px-2 py-2 w-10 text-center">
											<input
												ref={selectAllCheckboxRef}
												type="checkbox"
												checked={allFilteredRowsSelected}
												disabled={!filtered.length || bulkStatusSaving}
												onChange={() => setBulkSelectedIds(allFilteredRowsSelected ? [] : filtered.map((appointment) => appointment.id))}
												aria-label="Select all appointments matching the current filters"
												title="Select all appointments matching the current filters"
											/>
										</th>
									)}
									{visibleCols.date && <SortTh k="date" label="Date" />}
									{visibleCols.lab && <SortTh k="lab" label="Lab Name" />}
									{visibleCols.tpa && <SortTh k="tpa" label="TPA Name" />}
									{visibleCols.ins && <SortTh k="ins" label="Insurance" />}
									{visibleCols.assignedStaff && <SortTh k="assignedStaff" label="Assigned Staff" />}
									{visibleCols.status && <SortTh k="status" label="Status" />}
									{visibleCols.client && <SortTh k="client" label="Client Name" />}
									{visibleCols.proposal && <SortTh k="proposal" label="Proposal No" />}
									{visibleCols.mobile && <SortTh k="mobile" label="Mobile No" />}
									{visibleCols.visit && <SortTh k="visit" label="Visit" />}
									{visibleCols.location && <SortTh k="location" label="Location" />}
									{visibleCols.gender && <SortTh k="gender" label="Gender" />}
									{visibleCols.age && <SortTh k="age" label="Age" />}
									{visibleCols.serviceType && <SortTh k="serviceType" label="Service Type" />}
									{visibleCols.payment && <SortTh k="payment" label="Payment Status" />}
									{visibleCols.extra && <SortTh k="extra" label="Extra (Rs)" align="right" />}
									{visibleCols.testAmount && <SortTh k="testAmount" label="Test Amount (Rs)" align="right" />}
									{visibleCols.totalAmount && <SortTh k="totalAmount" label="Total Amount (Rs)" align="right" />}
									{visibleCols.paymentDate && <SortTh k="paymentDate" label="Payment Date" />}
									{visibleCols.tests && <SortTh k="tests" label="Test" />}
								</tr>
							</thead>

							<tbody>
								{loading ? (
									<tr>
										<td colSpan={Math.max(tableColumnCount, 1)} className="px-3 py-4 text-center text-sm text-gray-500">
											Loading…
										</td>
									</tr>
								) : (
									(() => {
										if (filtered.length === 0) {
											return (
												<tr>
												<td colSpan={Math.max(tableColumnCount, 1)} className="px-3 py-4 text-center text-sm text-gray-500">
														No appointments found
													</td>
												</tr>
											);
										}
										return filtered.map((a) => {
											const lab = labs.find(l => l.id === a.labId);
											const vendor = (lab?.vendors?.find(v => v.id === a.vendorId)) || vendors.find(v => v.id === a.vendorId);
											const ins = insurers.find(i => i.id === a.insuranceCompanyId);
											const selected = selectedRowId === a.id || bulkSelectedIds.includes(a.id);

											let visitTypeLabel = '';
											if (a.visitType === 'CENTER') visitTypeLabel = 'Center';
											else if (a.visitType === 'HOME') visitTypeLabel = 'Home';

											return (
												<tr
													key={a.id}
													className={`border-t hover:bg-gray-50 ${selected ? 'bg-brand/5' : ''} cursor-pointer`}
													onClick={() => {
														if (inlineEdit) return;
														startEdit(a);
													}}
													title="Click row to edit"
													onMouseDown={() => setSelectedRowId(a.id)}
												>
													{canBulkChangeStatus && (
														<td className="px-2 py-2 text-center" onClick={(event) => event.stopPropagation()}>
															<input
																type="checkbox"
																checked={bulkSelectedIds.includes(a.id)}
																onChange={() => toggleBulkAppointment(a.id)}
																onMouseDown={(event) => event.stopPropagation()}
																aria-label={`Select ${a.clientName || a.clientRef || 'appointment'}`}
															/>
														</td>
													)}
													{visibleCols.date && <td className="px-3 py-2 text-sm whitespace-nowrap">{formatDateOnly(a.apptAt)}</td>}
													{visibleCols.lab && <td className="px-3 py-2 text-sm">{lab?.nickName ?? ''}</td>}
													{visibleCols.tpa && <td className="px-3 py-2 text-sm">{vendor?.tpaName ?? ''}</td>}
													{visibleCols.ins && <td className="px-3 py-2 text-sm">{ins?.nickName ?? ''}</td>}
													{visibleCols.assignedStaff && (
								<td
									className="px-3 py-2 text-sm min-w-[190px]"
									title="Double-click to assign or reassign staff"
									onMouseDown={(e) => {
										e.stopPropagation();
										setSelectedRowId(a.id);
									}}
									onClick={(e) => e.stopPropagation()}
									onDoubleClick={(e) => {
										e.stopPropagation();
										beginStaffEdit(a);
									}}
								>
									{staffEdit?.rowId === a.id ? (
										<div className="flex items-start gap-1" onClick={(e) => e.stopPropagation()}>
											<div className="min-w-0 flex-1">
												<select
													autoFocus
													value={staffEdit.assignedToId}
														onChange={(e) => void saveAssignedStaff(a, e.target.value)}
														onKeyDown={(e) => { if (e.key === 'Escape') cancelStaffEdit(); }}
													disabled={staffSavingRowId === a.id}
													className="w-full max-w-[190px] rounded border bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand/50 disabled:bg-gray-100"
													title="Select a new staff member to assign or reassign this appointment"
												>
													<option value="">Unassigned (remove staff)</option>
									{staffOptions.filter(user =>
										allStaffAccess || Boolean(a.labId && (
											user.labId === a.labId || user.assignedLabIds?.includes(a.labId)
										)),
									).map(user => (
														<option key={user.id} value={user.id}>
															{user.name || user.userId || user.email || user.id}
														</option>
													))}
												</select>
												{staffEditError && staffEdit?.rowId === a.id && (
													<div className="mt-1 max-w-[190px] text-xs text-red-600" title={staffEditError}>{staffEditError}</div>
												)}
											</div>
											<button
												type="button"
												className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
												onClick={(e) => { e.stopPropagation(); cancelStaffEdit(); }}
												disabled={staffSavingRowId === a.id}
												title="Cancel staff edit"
											>
												<X className="h-4 w-4" />
											</button>
										</div>
									) : (
										<span className="inline-block min-w-[70px] rounded px-1 py-1 hover:bg-yellow-50">
											{getAssignedStaffName(a) || <span className="text-gray-400 italic">Unassigned</span>}
										</span>
									)}
								</td>
							)}
													{visibleCols.status && (
														<td className="px-3 py-2 text-sm whitespace-nowrap">
															<span className={`inline-flex items-center px-2 py-1 rounded text-xs font-medium ${statusClasses(a.status)}`}>{a.status ?? ''}</span>
														</td>
													)}
													{visibleCols.client && <td className="px-3 py-2 text-sm">{a.clientName ?? ''}</td>}
													{visibleCols.proposal && <td className="px-3 py-2 text-sm">{a.clientRef ?? ''}</td>}
													{visibleCols.mobile && <td className="px-3 py-2 text-sm whitespace-nowrap">{a.phone ?? ''}</td>}
													{visibleCols.visit && <td className="px-3 py-2 text-sm">{visitTypeLabel}</td>}
													{visibleCols.location && <td className="px-3 py-2 text-sm">{a.location ?? ''}</td>}
													{visibleCols.gender && <td className="px-3 py-2 text-sm">{a.gender ?? ''}</td>}
													{visibleCols.age && <td className="px-3 py-2 text-sm">{a.age ?? ''}</td>}
													{visibleCols.serviceType && <td className="px-3 py-2 text-sm">{a.serviceType ?? ''}</td>}
													{visibleCols.payment && <td className="px-3 py-2 text-sm whitespace-nowrap">{a.paymentStatus ?? ''}</td>}

													{visibleCols.extra && renderInlineEditableAmountCell(a, 'extraChargeRs', 'right')}
													{visibleCols.testAmount && renderInlineEditableAmountCell(a, 'testAmountRs', 'right')}

													{visibleCols.totalAmount && (
														<td className="px-3 py-2 text-sm text-right font-medium">
															{getTotalAmount(a)}
														</td>
													)}
													{visibleCols.paymentDate && <td className="px-3 py-2 text-sm whitespace-nowrap">{formatDateOnly(a.paymentDate)}</td>}
													{visibleCols.tests && (
														<td className="px-3 py-2 text-sm whitespace-nowrap">
															{a.testSummary ?? formatTestCodes(a)}
														</td>
													)}
												</tr>
											);
										});
									})()
								)}
							</tbody>

							{(visibleCols.extra || visibleCols.testAmount || visibleCols.totalAmount) && (
								<tfoot className="sticky bottom-0 bg-white">
									{visibleCols.extra && (
										<tr className="border-t">
											<td
												colSpan={Math.max(tableColumnCount - 1, 1)}
												className="px-3 py-2 text-sm font-semibold text-right bg-gray-50"
											>
												Total Extra (Rs)
											</td>
											<td className="px-3 py-2 text-sm font-semibold text-right bg-gray-50">
												{extraTotal}
											</td>
										</tr>
									)}
									{visibleCols.testAmount && (
										<tr className="border-t">
											<td
												colSpan={Math.max(tableColumnCount - 1, 1)}
												className="px-3 py-2 text-sm font-semibold text-right bg-gray-50"
											>
												Total Test Amount (Rs)
											</td>
											<td className="px-3 py-2 text-sm font-semibold text-right bg-gray-50">
												{testAmountTotal}
											</td>
										</tr>
									)}
									{visibleCols.totalAmount && (
										<tr className="border-t">
											<td
												colSpan={Math.max(tableColumnCount - 1, 1)}
												className="px-3 py-2 text-sm font-semibold text-right bg-gray-50"
											>
												Total Amount (Rs)
											</td>
											<td className="px-3 py-2 text-sm font-semibold text-right bg-gray-50">
												{totalAmountTotal}
											</td>
										</tr>
									)}
								</tfoot>
							)}
						</table>
					</div>
				</div>

				{listErr && <div className="mt-3 text-sm text-red-600">{listErr}</div>}
			</div>

			{bulkStatusOpen && canBulkChangeStatus && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" role="presentation">
					<div className="bg-white rounded-xl shadow-lg w-full max-w-lg max-h-[calc(100vh-1.5rem)] flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="bulk-status-title">
						<div className="flex items-center justify-between p-4 border-b">
							<div>
								<h3 id="bulk-status-title" className="font-semibold">Change Appointment Status</h3>
								<p className="mt-1 text-sm text-gray-500">
									{bulkSelectedIds.length} selected appointment{bulkSelectedIds.length === 1 ? '' : 's'}
								</p>
							</div>
							<button type="button" className="p-1 rounded hover:bg-gray-100" onClick={() => setBulkStatusOpen(false)} disabled={bulkStatusSaving} aria-label="Close">
								<X className="h-5 w-5" />
							</button>
						</div>
						<div className="p-4 space-y-4 overflow-y-auto">
							<label className="block text-sm font-medium" htmlFor="bulk-appointment-status">New status</label>
							<select
								id="bulk-appointment-status"
								className="w-full rounded border px-3 py-2"
								value={bulkStatus}
								onChange={(event) => setBulkStatus(event.target.value)}
								disabled={bulkStatusSaving}
							>
								{STATUS_OPTS.map((option) => <option key={option} value={option}>{option}</option>)}
							</select>

							{bulkStatusError && <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{bulkStatusError}</div>}

							{bulkStatusResult && bulkStatusResult.failureCount > 0 && (
								<div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
									<p className="font-medium">
										Updated {bulkStatusResult.updatedCount}; could not update {bulkStatusResult.failureCount} appointment{bulkStatusResult.failureCount === 1 ? '' : 's'}.
									</p>
									<p className="mt-1">Successful changes were saved. Failed appointments remain selected.</p>
									<ul className="mt-2 max-h-40 space-y-2 overflow-y-auto list-disc pl-5">
										{bulkStatusResult.failures.map((failure) => (
											<li key={failure.id}>
												<span className="font-medium">{[failure.clientRef, failure.clientName].filter(Boolean).join(' — ') || failure.id}:</span> {failure.reason}
											</li>
										))}
									</ul>
								</div>
							)}
						</div>
						<div className="p-3 border-t flex justify-end gap-2">
							<button type="button" className="rounded border px-3 py-1.5" onClick={() => setBulkStatusOpen(false)} disabled={bulkStatusSaving}>Close</button>
							<button
								type="button"
								className="inline-flex items-center gap-2 rounded bg-brand px-4 py-1.5 text-white disabled:opacity-60"
								onClick={() => void applyBulkStatus()}
								disabled={bulkStatusSaving || !bulkSelectedIds.length}
							>
								{bulkStatusSaving ? 'Applying…' : bulkStatusResult?.failureCount ? 'Retry failed appointments' : 'Apply'}
							</button>
						</div>
					</div>
				</div>
			)}

			{delOpen && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3">
					<div className="bg-white rounded-xl shadow-lg w-full max-w-md">
						<div className="flex items-center justify-between p-3 border-b">
							<h3 className="font-semibold inline-flex items-center gap-2">
								<AlertTriangle className="h-4 w-4 text-red-600" />
								Delete Appointment
							</h3>
							<button className="p-1 rounded hover:bg-gray-100" onClick={() => setDelOpen(false)}><X className="h-5 w-5" /></button>
						</div>
						<div className="p-4 text-sm">
							{delErr && <div className="mb-2 text-red-600">{delErr}</div>}
							Are you sure you want to delete this appointment? This will mark it as <b>inactive</b>.
						</div>
						<div className="p-3 border-t flex justify-end gap-2">
							<button className="rounded border px-3 py-1.5" onClick={() => setDelOpen(false)} disabled={delLoading}>Cancel</button>
							<button
								className="rounded bg-red-600 text-white px-3 py-1.5 disabled:opacity-60"
								onClick={onDelete}
								disabled={delLoading}
							>
								{delLoading ? 'Deleting…' : 'Delete'}
							</button>
						</div>
					</div>
				</div>
			)}

			{reqOpen && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3">
					<div className="bg-white rounded-xl shadow-lg w-full max-w-lg">
						<div className="flex items-center justify-between p-3 border-b">
							<h3 className="font-semibold inline-flex items-center gap-2">
								<Info className="h-4 w-4 text-brand-600" />
								Missing Information
							</h3>
							<button className="p-1 rounded hover:bg-gray-100" onClick={() => setReqOpen(false)}>
								<X className="h-5 w-5" />
							</button>
						</div>
						<div className="p-4 text-sm leading-relaxed">
							{reqList.length > 0
								? <span>Please fill required fields: <b>{reqList.join(', ')}</b>.</span>
								: <span>Please fill required fields.</span>}
						</div>
						<div className="p-3 border-t flex justify-end">
							<button className="rounded bg-brand text-white px-4 py-1.5" onClick={() => setReqOpen(false)}>OK</button>
						</div>
					</div>
				</div>
			)}

			{testsOpen && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3">
					<div className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[calc(100vh-1.5rem)] flex flex-col overflow-hidden">
						<div className="flex items-start justify-between p-4 border-b">
							<div>
								<h3 className="text-base font-semibold">Test Details</h3>
								<p className="text-xs text-gray-500 mt-0.5">
									Please confirm tests before saving the appointment.
								</p>
							</div>
							<button
								className="p-1 rounded hover:bg-gray-100"
								onClick={() => { setTestsOpen(false); setPendingCreate(false); }}
								title="Close"
							>
								<X className="h-5 w-5" />
							</button>
						</div>

						<div className="p-4 space-y-4 text-sm overflow-y-auto">
							<div className="rounded-xl border p-4">
								<div className="font-medium mb-2">Blood Test</div>
								<div className="flex flex-wrap gap-2">
									<Pill active={bloodTest === 'No'} onClick={() => setBloodTest('No')}>No</Pill>
									<Pill active={bloodTest === 'FB'} onClick={() => setBloodTest('FB')}>FB (Fasting)</Pill>
									<Pill active={bloodTest === 'B'} onClick={() => setBloodTest('B')}>B (Random)</Pill>
								</div>
							</div>

							<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
								<div className="rounded-xl border p-4">
									<div className="font-medium mb-2">Urine Test</div>
									<Toggle checked={urineTest} onChange={setUrineTest} label="Urine Test" />
								</div>

								<div className="rounded-xl border p-4">
									<div className="font-medium mb-2">ECG</div>
									<Toggle checked={ecg} onChange={setEcg} label="ECG" />
								</div>

								<div className="rounded-xl border p-4">
									<div className="font-medium mb-2">TMT</div>
									<Toggle checked={tmt} onChange={setTmt} label="TMT" />
								</div>

								<div className="rounded-xl border p-4">
									<div className="font-medium mb-2">2D Echo</div>
									<Toggle checked={twoDEcho} onChange={setTwoDEcho} label="2D Echo" />
								</div>

								<div className="rounded-xl border p-4">
									<div className="font-medium mb-2">USG Scan</div>
									<Toggle checked={usgScan} onChange={setUsgScan} label="USG Scan" />
								</div>

								<div className="rounded-xl border p-4">
									<div className="font-medium mb-2">Application Form</div>
									<select
										className="w-full border rounded-lg px-3 py-2"
										value={applicationForm}
										onChange={(e) => setApplicationForm(e.target.value as 'MER' | 'FMR' | 'ALL' | 'DIGITAL_MER')}
									>
										<option value="MER">MER</option>
										<option value="FMR">FMR</option>
										<option value="ALL">ALL</option>
										<option value="DIGITAL_MER">Digital MER</option>
									</select>
								</div>
							</div>

							<div className="rounded-xl bg-gray-50 border px-4 py-3 text-xs text-gray-600">
								<b>Summary:</b> {[
									bloodTest !== 'No' ? bloodTest : null,
									urineTest ? 'U' : null,
									ecg ? 'ECG' : null,
									tmt ? 'TMT' : null,
									twoDEcho ? '2D Echo' : null,
									usgScan ? 'USG Scan' : null,
									applicationForm === 'DIGITAL_MER' ? 'Digital MER' : applicationForm,
								].filter(Boolean).join(', ') || 'No tests selected'}
							</div>
						</div>

						<div className="p-4 border-t flex justify-end gap-2">
							<button
								type="button"
								className="rounded-lg border px-4 py-2 text-sm"
								onClick={() => { setTestsOpen(false); setPendingCreate(false); }}
							>
								Cancel
							</button>
							<button
								type="button"
								className="rounded-lg bg-brand text-white px-4 py-2 text-sm"
								onClick={handleSaveTests}
							>
								Save
							</button>
						</div>
					</div>
				</div>
			)}

			<div className="hidden">
				<ResponsiveContainer width="100%" height={200}>
					<LineChart data={trendData}>
						<CartesianGrid strokeDasharray="3 3" />
						<XAxis dataKey="date" />
						<YAxis />
						<Tooltip />
						<Line type="monotone" dataKey="count" strokeWidth={2} />
					</LineChart>
				</ResponsiveContainer>
			</div>
		</div>
	);
}

/* ---------- Small subcomponents ---------- */

function DateRangeDropdown({
	rangeOpen, setRangeOpen,
	fDateFrom, fDateTo, setFDateFrom, setFDateTo,
	rangeRef,
}: Readonly<{
	rangeOpen: boolean;
	setRangeOpen: (v: boolean) => void;
	fDateFrom: string;
	fDateTo: string;
	setFDateFrom: (v: string) => void;
	setFDateTo: (v: string) => void;
	rangeRef: React.RefObject<HTMLDivElement>;
}>) {
	let rangeLabel = '';
	if (!fDateFrom && !fDateTo) rangeLabel = 'All dates';
	else if (fDateFrom && fDateTo) rangeLabel = `${fDateFrom} → ${fDateTo}`;
	else if (fDateFrom) rangeLabel = `${fDateFrom} → …`;
	else rangeLabel = `… → ${fDateTo}`;

	return (
		<div ref={rangeRef} className="relative">
			<label className="block text-xs text-gray-600 mb-1">Date range</label>
			<button
				type="button"
				onClick={() => setRangeOpen(!rangeOpen)}
				className="inline-flex items-center gap-2 border rounded px-3 py-2"
				title="Choose date range"
			>
				<SlidersHorizontal className="h-4 w-4" />
				<span className="text-sm">{rangeLabel}</span>
				<ChevronDown className="h-4 w-4 opacity-70" />
			</button>

			{rangeOpen && (
				<div className="absolute z-20 mt-1 w-[320px] rounded border bg-white shadow p-3 right-0">
					<div className="grid grid-cols-1 gap-2">
						<div>
							<label className="block text-xs text-gray-600 mb-1">From</label>
							<input type="date" className="w-full border rounded px-3 py-2" value={fDateFrom} onChange={(e) => setFDateFrom(e.target.value)} />
						</div>
						<div>
							<label className="block text-xs text-gray-600 mb-1">To</label>
							<input type="date" className="w-full border rounded px-3 py-2" value={fDateTo} onChange={(e) => setFDateTo(e.target.value)} />
						</div>
						<div className="flex gap-2 pt-1">
							<button
								type="button"
								className="border rounded px-3 py-1.5 text-sm"
								onClick={() => { setFDateFrom(''); setFDateTo(''); setRangeOpen(false); }}
							>
								Clear
							</button>
							<button
								type="button"
								className="ml-auto bg-brand text-white rounded px-3 py-1.5 text-sm"
								onClick={() => setRangeOpen(false)}
							>
								Apply
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}

function ColumnsDropdown({
	colsOpen, setColsOpen, colsRef, visibleCols, toggleCol,
}: Readonly<{
	colsOpen: boolean;
	setColsOpen: (v: boolean) => void;
	colsRef: React.RefObject<HTMLDivElement>;
	visibleCols: Record<
		'date' | 'lab' | 'tpa' | 'ins' | 'client' | 'proposal' | 'mobile' | 'visit' | 'location' | 'status' |
		'extra' | 'testAmount' | 'totalAmount' |
		'payment' | 'gender' | 'age' | 'serviceType' | 'paymentDate' | 'tests' | 'assignedStaff',
		boolean
	>;
	toggleCol: (k: any) => void;
}>) {
	const items: [keyof typeof visibleCols, string][] = [
		['date', 'Date'],
		['lab', 'Lab'],
		['tpa', 'TPA'],
		['ins', 'Insurance'],
		['assignedStaff', 'Assigned Staff'],
		['client', 'Client'],
		['proposal', 'Proposal No'],
		['status', 'Status'],
		['visit', 'Visit Type'],
		['location', 'Location'],
		['gender', 'Gender'],
		['age', 'Age'],
		['mobile', 'Mobile'],
		['serviceType', 'Service Type'],
		['payment', 'Payment Status'],
		['extra', 'Extra Rs'],
		['testAmount', 'Test Amount Rs'],
		['totalAmount', 'Total Amount Rs'],
		['paymentDate', 'Payment Date'],
		['tests', 'Test'],
	];

	return (
		<div ref={colsRef} className="relative">
			<label className="block text-xs text-gray-600 mb-1 invisible">Columns</label>
			<button
				type="button"
				onClick={() => setColsOpen(!colsOpen)}
				className="inline-flex items-center gap-2 border rounded px-3 py-2"
				title="Show/Hide columns"
			>
				Select Columns
				<ChevronDown className="h-4 w-4 opacity-70" />
			</button>

			{colsOpen && (
				<div className="absolute right-0 z-20 mt-1 w-[320px] rounded border bg-white shadow p-2">
					<div className="grid grid-cols-2 gap-1 text-sm">
						{items.map(([k, label]) => (
							<label key={k} className="inline-flex items-center gap-2 px-2 py-1 rounded hover:bg-gray-50 cursor-pointer">
								<input type="checkbox" checked={visibleCols[k]} onChange={() => toggleCol(k)} />
								{label}
							</label>
						))}
					</div>
				</div>
			)}
		</div>
	);
}
