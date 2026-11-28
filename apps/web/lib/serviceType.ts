export function isOutSourceServiceType(serviceType?: string | null): boolean {
	const normalized = (serviceType ?? '').trim().toLowerCase();
	// Older appointments may still have the former "Others" value.
	return normalized === 'outsource' || normalized === 'others';
}
