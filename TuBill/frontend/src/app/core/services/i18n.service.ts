import { Injectable, signal } from '@angular/core';
import { LanguageCode } from '@tubill/shared';

const TRANSLATIONS: Record<LanguageCode, Record<string, string>> = {
  en: {
    'app.name': 'TuBill',
    'app.tagline': 'Smart Billing. Simple Business.',
    'nav.dashboard': 'Dashboard',
    'nav.sales': 'Quick Billing (POS)',
    'nav.invoices': 'Invoices',
    'nav.purchases': 'Purchases',
    'nav.products': 'Products',
    'nav.inventory': 'Inventory',
    'nav.customers': 'Customers',
    'nav.suppliers': 'Suppliers',
    'nav.payments': 'Payments',
    'nav.expenses': 'Expenses',
    'nav.reports': 'Reports',
    'nav.settings': 'Settings',
    'nav.logout': 'Logout',
    'status.online': 'Online',
    'status.offline': 'Offline',
    'status.syncing': 'Syncing...',
    'status.pending': 'Sync Pending',
    'auth.login': 'Sign In',
    'auth.signup': 'Create Account',
    'auth.forgot': 'Forgot Password?',
    'auth.email': 'Email Address',
    'auth.password': 'Password',
    'auth.name': 'Full Name',
    'auth.devMode': 'Quick Dev Login (Local Mode)',
    'dash.salesToday': 'Sales Today',
    'dash.salesMonth': 'Sales This Month',
    'dash.purchases': 'Total Purchases',
    'dash.receivables': 'Receivables',
    'dash.payables': 'Payables',
    'dash.expenses': 'Expenses',
    'dash.grossProfit': 'Est. Gross Profit',
    'dash.lowStock': 'Low Stock Items',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.delete': 'Archive',
    'common.search': 'Search...',
    'common.add': 'Add New',
    'common.exportCsv': 'Export CSV',
    'common.loading': 'Loading...',
    'billing.finalize': 'Finalize & Generate Invoice',
    'billing.saveDraft': 'Save as Draft',
    'billing.saveOffline': 'Save Offline Draft',
    'billing.downloadPdf': 'Download PDF',
    'billing.print': 'Print',
    'billing.shareWhatsapp': 'Share WhatsApp'
  },
  hi: {
    'app.name': 'टू-बिल (TuBill)',
    'app.tagline': 'स्मार्ट बिलिंग। सरल व्यापार।',
    'nav.dashboard': 'डैशबोर्ड',
    'nav.sales': 'नया बिल (POS)',
    'nav.invoices': 'इनवॉइस / बिल',
    'nav.purchases': 'खरीद (Purchase)',
    'nav.products': 'उत्पाद (Products)',
    'nav.inventory': 'स्टॉक / इन्वेंटरी',
    'nav.customers': 'ग्राहक',
    'nav.suppliers': 'सप्लायर',
    'nav.payments': 'भुगतान',
    'nav.expenses': 'खर्च',
    'nav.reports': 'रिपोर्ट्स',
    'nav.settings': 'सेटिंग्स',
    'nav.logout': 'लॉग आउट',
    'status.online': 'ऑनलाइन',
    'status.offline': 'ऑफ़लाइन',
    'status.syncing': 'सिंक हो रहा है...',
    'status.pending': 'सिंक बाकी',
    'auth.login': 'लॉग इन करें',
    'auth.signup': 'नया खाता बनाएं',
    'auth.forgot': 'पासवर्ड भूल गए?',
    'auth.email': 'ईमेल पता',
    'auth.password': 'पासवर्ड',
    'auth.name': 'पूरा नाम',
    'auth.devMode': 'लोकल डेव लॉगिन',
    'dash.salesToday': 'आज की बिक्री',
    'dash.salesMonth': 'इस महीने की बिक्री',
    'dash.purchases': 'कुल खरीद',
    'dash.receivables': 'बाकी लेना (Receivables)',
    'dash.payables': 'बाकी देना (Payables)',
    'dash.expenses': 'कुल खर्च',
    'dash.grossProfit': 'अनुमानित लाभ',
    'dash.lowStock': 'कम स्टॉक आइटम',
    'common.save': 'सहेजें',
    'common.cancel': 'रद्द करें',
    'common.delete': 'हटाएं',
    'common.search': 'खोजें...',
    'common.add': 'नया जोड़ें',
    'common.exportCsv': 'CSV डाउनलोड',
    'common.loading': 'लोड हो रहा है...',
    'billing.finalize': 'बिल फाइनल करें',
    'billing.saveDraft': 'ड्राफ्ट सहेजें',
    'billing.saveOffline': 'ऑफ़लाइन ड्राफ्ट सहेजें',
    'billing.downloadPdf': 'PDF डाउनलोड',
    'billing.print': 'प्रिंट करें',
    'billing.shareWhatsapp': 'व्हाट्सएप पर भेजें'
  }
};

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<LanguageCode>(
    (localStorage.getItem('tubill_lang') as LanguageCode) || 'en'
  );

  setLanguage(code: LanguageCode): void {
    this.lang.set(code);
    localStorage.setItem('tubill_lang', code);
  }

  toggleLanguage(): void {
    this.setLanguage(this.lang() === 'en' ? 'hi' : 'en');
  }

  t(key: string): string {
    return TRANSLATIONS[this.lang()][key] ?? TRANSLATIONS['en'][key] ?? key;
  }
}
