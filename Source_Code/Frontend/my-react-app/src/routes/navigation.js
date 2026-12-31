import {
  LayoutDashboard, FileText, PlusCircle, Radar, Bell, Settings, Gift, Lightbulb, ClipboardList, BrainCircuit,
  Siren, BarChart3, Banknote, Wallet, ListChecks, Users, UserCog, HardHat, Building2, Tags, ScrollText, Activity, Landmark,
} from 'lucide-react'

const common = [
  { to: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
  { to: '/solutions', label: 'Knowledge Base', icon: Lightbulb },
  { to: '/profile', label: 'Profile & Settings', icon: Settings },
]

export const NAV = {
  citizen: [
    { to: '/citizen/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/citizen/grievances', label: 'My Grievances', icon: FileText },
    { to: '/citizen/submit', label: 'Submit Grievance', icon: PlusCircle },
    { to: '/citizen/track', label: 'Track Grievance', icon: Radar },
    { group: 'Account' },
    { to: '/citizen/rewards', label: 'Rewards & Coupons', icon: Gift },
    ...common,
  ],
  officer: [
    { to: '/officer/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/officer/grievances', label: 'Grievance Queue', icon: ClipboardList },
    { to: '/officer/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/officer/ai-insights', label: 'AI Intelligence', icon: BrainCircuit },
    { to: '/officer/report', label: 'Daily Report', icon: FileText },
    { to: '/officer/incidents', label: 'Incidents', icon: Siren },
    { group: 'Account' },
    ...common,
  ],
  worker: [
    { to: '/worker/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/worker/tasks', label: 'My Tasks', icon: ListChecks },
    { to: '/worker/earnings', label: 'Earnings', icon: Wallet },
    { to: '/worker/withdrawals', label: 'Withdrawals', icon: Banknote },
    { group: 'Account' },
    ...common,
  ],
  admin: [
    { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { group: 'Operations' },
    { to: '/admin/grievances', label: 'Grievances', icon: ClipboardList },
    { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/admin/ai-insights', label: 'AI Intelligence', icon: BrainCircuit },
    { to: '/admin/report', label: 'Daily Report', icon: FileText },
    { to: '/admin/incidents', label: 'Incidents', icon: Siren },
    { group: 'Management' },
    { to: '/admin/users', label: 'All Users', icon: Users },
    { to: '/admin/officers', label: 'Officers', icon: UserCog },
    { to: '/admin/workers', label: 'Workers', icon: HardHat },
    { to: '/admin/departments', label: 'Departments', icon: Building2 },
    { to: '/admin/categories', label: 'Categories', icon: Tags },
    { to: '/admin/withdrawals', label: 'Withdrawals', icon: Landmark },
    { group: 'Governance' },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: ScrollText },
    { to: '/admin/system', label: 'System Activity', icon: Activity },
    ...common,
  ],
}

export const CRUMB_LABELS = {
  citizen: 'Citizen', officer: 'Officer', worker: 'Worker', admin: 'Admin',
  dashboard: 'Dashboard', grievances: 'Grievances', submit: 'Submit grievance', 'submit-form': 'Classic form', track: 'Track', rewards: 'Rewards',
  'ai-insights': 'AI Intelligence', incidents: 'Incidents', users: 'Users', officers: 'Officers', workers: 'Workers',
  departments: 'Departments', categories: 'Categories', 'audit-logs': 'Audit logs', withdrawals: 'Withdrawals',
  system: 'System activity', notifications: 'Notifications', profile: 'Profile & settings', tasks: 'Tasks',
  analytics: 'Analytics', earnings: 'Earnings', solutions: 'Knowledge base', report: 'Daily Report',
}