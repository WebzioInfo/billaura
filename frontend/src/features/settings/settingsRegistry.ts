export interface SettingsLinkItem {
  id: string;
  label: string;
  route: string;
  keywords: string[];
  description?: string;
}

export interface SettingsCategoryCard {
  id: string;
  title: string;
  section: 'organization' | 'modules' | 'hr' | 'automation';
  column?: number; // 1-4 for Organization Settings 4-column layout
  headerBg: string;
  headerText: string;
  iconName:
    | 'building'
    | 'users'
    | 'tax'
    | 'sliders'
    | 'palette'
    | 'trending'
    | 'shopping'
    | 'package'
    | 'landmark'
    | 'briefcase'
    | 'zap'
    | 'database';
  items: SettingsLinkItem[];
}

export const SETTINGS_REGISTRY: SettingsCategoryCard[] = [
  // ================= ORGANIZATION SETTINGS (4-Column Grid) =================
  {
    id: 'organization',
    title: 'Organization',
    section: 'organization',
    column: 1,
    headerBg: '#ECFDF5',
    headerText: '#15803D',
    iconName: 'building',
    items: [
      { id: 'org-profile', label: 'Profile', route: '/settings?tab=company', keywords: ['company', 'profile', 'address', 'gstin', 'pan', 'logo'] },
      { id: 'org-branding', label: 'Branding', route: '/settings?tab=invoice-branding', keywords: ['branding', 'logo', 'color', 'invoice', 'theme'] },
      { id: 'org-branches', label: 'Branches', route: '/settings?tab=branches', keywords: ['branches', 'locations', 'warehouses'] },
      { id: 'org-subscription', label: 'Manage Subscription', route: '/settings?tab=subscription', keywords: ['subscription', 'plan', 'billing', 'license'] },
    ],
  },
  {
    id: 'users-roles',
    title: 'Users & Roles',
    section: 'organization',
    column: 2,
    headerBg: '#FEF2F2',
    headerText: '#B91C1C',
    iconName: 'users',
    items: [
      { id: 'users', label: 'Users', route: '/settings?tab=users', keywords: ['users', 'team', 'invite', 'staff', 'members'] },
      { id: 'roles', label: 'Roles & Permissions', route: '/settings?tab=roles', keywords: ['roles', 'permissions', 'access', 'rbac'] },
    ],
  },
  {
    id: 'taxes-compliance',
    title: 'Taxes & Compliance',
    section: 'organization',
    column: 2,
    headerBg: '#EFF6FF',
    headerText: '#1D4ED8',
    iconName: 'tax',
    items: [
      { id: 'gst-settings', label: 'Taxes (GST)', route: '/settings?tab=gst', keywords: ['gst', 'tax', 'cgst', 'sgst', 'igst', 'hsn'] },
      { id: 'tds-tcs', label: 'Direct Taxes (TDS)', route: '/settings?tab=tds', keywords: ['tds', 'tcs', 'direct tax', 'withholding'] },
      { id: 'audit-logs', label: 'Audit Logs', route: '/settings?tab=audit-logs', keywords: ['audit', 'logs', 'compliance', 'history'] },
    ],
  },
  {
    id: 'setup-configurations',
    title: 'Setup & Configurations',
    section: 'organization',
    column: 3,
    headerBg: '#FFF7ED',
    headerText: '#C2410C',
    iconName: 'sliders',
    items: [
      { id: 'general-prefs', label: 'General', route: '/settings?tab=preferences', keywords: ['general', 'preferences', 'timezone', 'date'] },
      { id: 'currencies', label: 'Currencies', route: '/settings?tab=currencies', keywords: ['currency', 'inr', 'usd', 'fx', 'exchange'] },
      { id: 'financial-year', label: 'Financial Year', route: '/settings?tab=financial-year', keywords: ['financial year', 'fy', 'fiscal', 'period'] },
      { id: 'opening-balances', label: 'Opening Balances', route: '/chart-of-accounts', keywords: ['opening', 'balances', 'ledger', 'coa'] },
      { id: 'security', label: 'Security & Access', route: '/settings?tab=security', keywords: ['security', 'password', '2fa', 'session'] },
    ],
  },
  {
    id: 'customization',
    title: 'Customization',
    section: 'organization',
    column: 4,
    headerBg: '#FFF7ED',
    headerText: '#C2410C',
    iconName: 'palette',
    items: [
      { id: 'numbering', label: 'Transaction Number Series', route: '/settings?tab=numbering', keywords: ['numbering', 'series', 'prefix', 'invoice number', 'sequence'] },
      { id: 'pdf-templates', label: 'PDF Templates', route: '/settings/templates', keywords: ['pdf', 'templates', 'print', 'layout'] },
      { id: 'email-notifications', label: 'Email Notifications', route: '/settings?tab=notifications', keywords: ['email', 'notifications', 'alerts', 'smtp'] },
      { id: 'commissions', label: 'Commission Rules', route: '/settings?tab=commissions', keywords: ['commission', 'salesperson', 'rules'] },
    ],
  },

  // ================= MODULE SETTINGS =================
  {
    id: 'sales-settings',
    title: 'Sales',
    section: 'modules',
    headerBg: '#EFF6FF',
    headerText: '#1D4ED8',
    iconName: 'trending',
    items: [
      { id: 'customers', label: 'Customers', route: '/settings?tab=contacts', keywords: ['customers', 'contacts', 'customer preferences', 'clients', 'receivables'] },
      { id: 'quotations', label: 'Quotations', route: '/quotations', keywords: ['quotations', 'estimates', 'quotes'] },
      { id: 'sales-orders', label: 'Sales Orders', route: '/sales-orders', keywords: ['sales orders', 'so'] },
      { id: 'invoices', label: 'Invoices', route: '/invoices', keywords: ['invoices', 'billing', 'sales'] },
      { id: 'receipts', label: 'Payments Received', route: '/receipts', keywords: ['payments', 'receipts', 'collections'] },
      { id: 'credit-notes', label: 'Credit Notes', route: '/credit-notes', keywords: ['credit notes', 'returns'] },
    ],
  },
  {
    id: 'purchases-settings',
    title: 'Purchases',
    section: 'modules',
    headerBg: '#F5F3FF',
    headerText: '#6D28D9',
    iconName: 'shopping',
    items: [
      { id: 'vendors', label: 'Vendors', route: '/settings?tab=contacts', keywords: ['vendors', 'vendor preferences', 'suppliers', 'payables'] },
      { id: 'purchase-orders', label: 'Purchase Orders', route: '/purchase-orders', keywords: ['purchase orders', 'po'] },
      { id: 'bills', label: 'Bills', route: '/bills', keywords: ['bills', 'purchases', 'vendor bills'] },
      { id: 'expenses', label: 'Expenses', route: '/expenses', keywords: ['expenses', 'spend'] },
      { id: 'vendor-payments', label: 'Payments Made', route: '/vendor-payments', keywords: ['payments made', 'payouts'] },
    ],
  },
  {
    id: 'inventory-settings',
    title: 'Items & Inventory',
    section: 'modules',
    headerBg: '#ECFDF5',
    headerText: '#15803D',
    iconName: 'package',
    items: [
      { id: 'items', label: 'Items & Products', route: '/products', keywords: ['items', 'products', 'sku', 'hsn'] },
      { id: 'warehouses', label: 'Warehouses', route: '/warehouses', keywords: ['warehouses', 'godown', 'locations'] },
      { id: 'adjustments', label: 'Inventory Adjustments', route: '/inventory', keywords: ['inventory', 'adjustments', 'stock'] },
    ],
  },
  {
    id: 'banking-accounting',
    title: 'Banking & Accounting',
    section: 'modules',
    headerBg: '#EFF6FF',
    headerText: '#1D4ED8',
    iconName: 'landmark',
    items: [
      { id: 'bank-accounts', label: 'Bank Accounts', route: '/settings?tab=bank-accounts', keywords: ['bank', 'accounts', 'upi', 'ifsc'] },
      { id: 'reconciliation', label: 'Bank Reconciliation', route: '/reconciliation', keywords: ['reconciliation', 'bank statement'] },
      { id: 'coa', label: 'Chart of Accounts', route: '/chart-of-accounts', keywords: ['chart of accounts', 'coa', 'ledgers'] },
      { id: 'journals', label: 'Manual Journals', route: '/journal-entries', keywords: ['journals', 'vouchers', 'jv'] },
    ],
  },

  // ================= HR & PAYROLL SETTINGS =================
  {
    id: 'hr-payroll',
    title: 'HR & Payroll',
    section: 'hr',
    headerBg: '#FDF2F8',
    headerText: '#BE185D',
    iconName: 'briefcase',
    items: [
      { id: 'employees', label: 'Employees', route: '/employees', keywords: ['employees', 'staff', 'hr'] },
      { id: 'departments', label: 'Departments & Designations', route: '/departments', keywords: ['departments', 'designations'] },
      { id: 'attendance', label: 'Attendance & Shifts', route: '/attendance', keywords: ['attendance', 'shifts', 'leave'] },
      { id: 'payroll', label: 'Payroll & Salary', route: '/payroll', keywords: ['payroll', 'salary', 'payslip'] },
    ],
  },

  // ================= AUTOMATION, INTEGRATIONS & DATA =================
  {
    id: 'integrations',
    title: 'Integrations',
    section: 'automation',
    headerBg: '#F0F9FF',
    headerText: '#0369A1',
    iconName: 'zap',
    items: [
      { id: 'smtp-integrations', label: 'Email, SMTP & Integrations', route: '/settings?tab=integrations', keywords: ['smtp', 'email', 'integrations', 'api', 'webhook'] },
    ],
  },
  {
    id: 'data-admin',
    title: 'Data Administration',
    section: 'automation',
    headerBg: '#F8FAFC',
    headerText: '#334155',
    iconName: 'database',
    items: [
      { id: 'backup', label: 'Backups', route: '/settings?tab=backup', keywords: ['backup', 'restore', 'export', 'data'] },
      { id: 'audit-history', label: 'Activity & Audit Logs', route: '/settings?tab=audit-logs', keywords: ['activity', 'audit', 'logs'] },
    ],
  },
];
