export interface PayslipAmounts {
  baseSalary?: number; seniorityAllowance?: number; performanceBonus?: number; otherBonuses?: number;
  transportAllowance?: number; housingAllowance?: number; mealAllowance?: number; overtimeAmount?: number;
  otherAllowances?: number; cnasEmployee?: number; cnasEmployer?: number; irgAmount?: number;
  advances?: number; loans?: number; otherDeductions?: number;
  leaveDeductions?: number; workedHolidayAmount?: number;
}

const amount = (value: unknown): number => Math.max(0, Number(value) || 0);

export function progressiveAnnualIrg(annualTaxable: number): number {
  const taxable=amount(annualTaxable),brackets=[[240000,0],[480000,.23],[960000,.27],[1920000,.30],[3840000,.33],[Infinity,.35]] as const;
  let lower=0,tax=0;
  for(const [upper,rate] of brackets){const slice=Math.max(0,Math.min(taxable,upper)-lower);tax+=slice*rate;if(taxable<=upper)break;lower=upper;}
  return tax;
}

export function calculateMonthlyIrg(monthlyTaxable: number): number {
  const raw=progressiveAnnualIrg(amount(monthlyTaxable)*12)/12;
  if(!raw)return 0;
  const abatement=Math.min(1500,Math.max(1000,raw*.4));
  return Math.max(0,Math.round((raw-abatement)*100)/100);
}

export interface FiscalIdentifiers { nif: string; nai: string; nis: string; rc: string; registerName: string }

/**
 * Section 310 — fiscal identifiers for a payslip. When the payslip is linked
 * to one of the company's registered trade registers (RC), the identifiers
 * attached to that register are used; otherwise the company settings
 * (Section 283) apply. Missing register fields fall back to the settings.
 */
export function resolveFiscalIdentifiers(settings: Record<string, unknown> = {}, register: Record<string, unknown> | null = null): FiscalIdentifiers {
  const pick = (key: string): string => {
    const registerValue = register ? String(register[key] ?? '').trim() : '';
    if (registerValue) return registerValue;
    return String(settings[key] ?? '').trim();
  };
  const nai = register && String(register.nai ?? register.ai ?? '').trim() ? String(register.nai ?? register.ai).trim() : String(settings.nai ?? settings.ai ?? '').trim();
  return {
    nif: pick('nif'),
    nai,
    nis: pick('nis'),
    rc: register && String(register.registerNumber ?? '').trim() ? String(register.registerNumber).trim() : String(settings.rc ?? '').trim(),
    registerName: register ? String(register.legalName ?? register.registerNumber ?? '').trim() : '',
  };
}

export interface FiscalHistoryEntry {
  eventDate?: string;
  snapshot?: Record<string, unknown> | null;
}

export interface FiscalResolution extends FiscalIdentifiers {
  /** Register snapshot actually used (history version at the document date, or the current register). */
  register: Record<string, unknown> | null;
  /** Effective date of the snapshot used ('' when the current register applies without history). */
  snapshotDate: string;
  /** True when the fiscal identifiers valid at the document date differ from the current register. */
  changed: boolean;
}

const fiscalKey = (register: Record<string, unknown> | null, key: string): string =>
  String(register?.[key] ?? (key === 'nai' ? register?.ai : undefined) ?? '').trim();

/**
 * Pick the trade-register snapshot valid on `asOfDate` from its history
 * (latest event on or before that date; earliest snapshot when the document
 * predates every entry). Falls back to the current register when there is
 * no usable history.
 */
export function fiscalSnapshotAt(
  register: Record<string, unknown> | null,
  history: FiscalHistoryEntry[] = [],
  asOfDate = ''
): FiscalSnapshotSelection {
  const entries = (history || [])
    .filter((entry) => entry && entry.snapshot && entry.eventDate)
    .map((entry) => ({ date: String(entry.eventDate).slice(0, 10), snapshot: entry.snapshot as Record<string, unknown> }))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!register || !entries.length) return { register, snapshotDate: '', changed: false };
  const asOf = String(asOfDate || '').slice(0, 10);
  const eligible = asOf ? entries.filter((entry) => entry.date <= asOf) : [];
  const picked = eligible.length ? eligible[eligible.length - 1] : entries[0];
  const keys = ['nif', 'nai', 'nis', 'registerNumber'];
  const changed = keys.some((key) => fiscalKey(picked.snapshot, key) !== fiscalKey(register, key));
  return { register: picked.snapshot, snapshotDate: picked.date, changed };
}

export interface FiscalSnapshotSelection {
  register: Record<string, unknown> | null;
  snapshotDate: string;
  changed: boolean;
}

/**
 * Resolve the fiscal identifiers of a trade register as they were valid on
 * `asOfDate`, using its dated history snapshots. `changed` tells callers
 * that the identifiers differ from the register's current ones, so they can
 * ask the user (or follow the configured behaviour) before printing.
 */
export function resolveFiscalIdentifiersAt(
  settings: Record<string, unknown> = {},
  register: Record<string, unknown> | null = null,
  history: FiscalHistoryEntry[] = [],
  asOfDate = ''
): FiscalResolution {
  const selection = fiscalSnapshotAt(register, history, asOfDate);
  const base = resolveFiscalIdentifiers(settings, selection.register || register);
  return { ...base, register: selection.register || register, snapshotDate: selection.snapshotDate, changed: selection.changed };
}

export function calculatePayslip(input: PayslipAmounts) {
  const gross=['baseSalary','seniorityAllowance','performanceBonus','otherBonuses','transportAllowance','housingAllowance','mealAllowance','overtimeAmount','otherAllowances','workedHolidayAmount'].reduce((sum,key)=>sum+amount(input[key as keyof PayslipAmounts]),0);
  const cnasEmployee=input.cnasEmployee===undefined?Math.round(gross*.09*100)/100:amount(input.cnasEmployee);
  const cnasEmployer=input.cnasEmployer===undefined?Math.round(gross*.26*100)/100:amount(input.cnasEmployer);
  const taxable=Math.max(0,gross-cnasEmployee),irg=input.irgAmount===undefined?calculateMonthlyIrg(taxable):amount(input.irgAmount);
  const other=amount(input.advances)+amount(input.loans)+amount(input.otherDeductions)+amount(input.leaveDeductions),deductions=cnasEmployee+irg+other;
  return{grossSalary:gross,cnasEmployee,cnasEmployer,taxableSalary:taxable,irgAmount:irg,totalDeductions:deductions,netPayable:Math.max(0,gross-deductions)};
}
