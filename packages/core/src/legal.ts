import type { UiLanguage } from './interface';

/**
 * Privacy policy and support text, shown in the phone app (Settings → About) and on the website at
 * /privacy and /support, the addresses given to App Store Connect and Play Console. Keep every
 * statement true of the code: update it before adding analytics, accounts, ads or any request.
 */

/** Where readers can reach the publisher. Must stay publicly reachable while the app is on sale. */
export const supportUrl = 'https://github.com/muhammad-rafey/quran-grammar/issues';

export interface LegalSection {
  readonly heading: string;
  readonly text: string;
}

export interface LegalPage {
  readonly title: string;
  /** Privacy policy only: the date of the last change. */
  readonly updated?: string;
  readonly sections: readonly LegalSection[];
  readonly contactLabel: string;
}

const privacy: Readonly<Record<UiLanguage, LegalPage>> = {
  en: {
    title: 'Privacy policy',
    updated: 'Last updated: 23 December 2026',
    sections: [
      {
        heading: 'Summary',
        text: 'The Quran Grammar app for iPhone, iPad and Android does not collect, share or sell any personal data. It has no accounts, no ads, no analytics and no tracking.',
      },
      {
        heading: 'What stays on your device',
        text: 'Your settings (language, theme, fonts, text size, translation and reading layout) are saved only on your device so the app can remember them. If you back up your device, that backup may include them. Practice answers are not saved.',
      },
      {
        heading: 'Internet use',
        text: 'All study content is included in the app, so reading and practice work offline. The app does not send us anything. Links to other websites open in your browser, and those websites follow their own privacy policies.',
      },
      {
        heading: 'Permissions',
        text: 'The app does not ask for your location, contacts, photos, camera, microphone or notifications.',
      },
      {
        heading: 'App stores',
        text: 'Apple and Google may give us download counts and, if you agreed to share them in your device settings, crash reports. These do not tell us who you are.',
      },
      {
        heading: 'The website',
        text: 'The Quran Grammar website saves the same settings in your browser. Like any website, its server receives your IP address and browser type in order to send you a page, and may keep them in technical logs for security and troubleshooting.',
      },
      {
        heading: 'Lesson reviewers on the website',
        text: 'The website currently lets scholars mark grammar lessons as reviewed. If you mark a lesson, the name you type, the lesson and the time are stored on our server, and anyone can see them. You can use a name of your choice. To have your name removed, contact us through the link below. This feature is not in the phone app.',
      },
      {
        heading: 'Children',
        text: 'The app is suitable for all ages and does not collect data from anyone, including children.',
      },
      {
        heading: 'Keeping and deleting data',
        text: 'We hold no personal data from the app, so there is nothing for us to delete. Deleting the app removes its settings from your device. Clearing your browser data removes the website’s settings.',
      },
      {
        heading: 'Changes and contact',
        text: 'If this policy changes, the new version will appear here with a new date. For any privacy question, contact us through the link below. That page is public, so please do not post private information there.',
      },
    ],
    contactLabel: 'Contact us',
  },
  ur: {
    title: 'رازداری کی پالیسی',
    updated: 'آخری تبدیلی: ۲۳ دسمبر ۲۰۲۶',
    sections: [
      {
        heading: 'خلاصہ',
        text: 'آئی فون، آئی پیڈ اور اینڈرائیڈ کے لیے قرآن گرامر ایپ آپ کی کوئی ذاتی معلومات جمع، شیئر یا فروخت نہیں کرتی۔ اس میں نہ اکاؤنٹ ہے، نہ اشتہار، نہ تجزیاتی نظام اور نہ ٹریکنگ۔',
      },
      {
        heading: 'آپ کے آلے پر کیا محفوظ رہتا ہے',
        text: 'آپ کی ترتیبات (زبان، تھیم، فونٹ، متن کا سائز، ترجمہ اور تلاوت کا انداز) صرف آپ کے آلے پر محفوظ ہوتی ہیں۔ اگر آپ اپنے آلے کا بیک اپ لیتے ہیں تو یہ ترتیبات اس میں شامل ہو سکتی ہیں۔ مشق کے جوابات محفوظ نہیں کیے جاتے۔',
      },
      {
        heading: 'انٹرنیٹ کا استعمال',
        text: 'مطالعے کا تمام مواد ایپ میں شامل ہے، اس لیے مطالعہ اور مشق انٹرنیٹ کے بغیر بھی ممکن ہے۔ ایپ ہمیں کچھ نہیں بھیجتی۔ دوسری ویب سائٹوں کے لنک آپ کے براؤزر میں کھلتے ہیں اور ان پر انہی کی رازداری کی پالیسی لاگو ہوتی ہے۔',
      },
      {
        heading: 'اجازتیں',
        text: 'ایپ آپ کے مقام، رابطوں، تصاویر، کیمرے، مائیکروفون یا اطلاعات کی اجازت نہیں مانگتی۔',
      },
      {
        heading: 'ایپ اسٹور',
        text: 'ایپل اور گوگل ہمیں ڈاؤن لوڈ کی تعداد بتا سکتے ہیں، اور اگر آپ نے اپنے آلے کی ترتیبات میں اجازت دی ہو تو کریش رپورٹ بھی۔ ان سے آپ کی شناخت ظاہر نہیں ہوتی۔',
      },
      {
        heading: 'ویب سائٹ',
        text: 'قرآن گرامر کی ویب سائٹ یہی ترتیبات آپ کے براؤزر میں محفوظ کرتی ہے۔ ہر ویب سائٹ کی طرح اس کا سرور صفحہ بھیجنے کے لیے آپ کا آئی پی ایڈریس اور براؤزر کی قسم وصول کرتا ہے، اور حفاظت اور خرابی دور کرنے کے لیے انہیں تکنیکی لاگ میں رکھ سکتا ہے۔',
      },
      {
        heading: 'ویب سائٹ پر اسباق کی نظرِ ثانی',
        text: 'ویب سائٹ پر فی الحال علما قواعد کے اسباق کو نظرِ ثانی شدہ نشان زد کر سکتے ہیں۔ اگر آپ کوئی سبق نشان زد کریں تو آپ کا لکھا ہوا نام، سبق اور وقت ہمارے سرور پر محفوظ ہوتے ہیں اور ہر کوئی انہیں دیکھ سکتا ہے۔ آپ اپنی پسند کا کوئی بھی نام لکھ سکتے ہیں۔ اپنا نام ہٹوانے کے لیے نیچے دیے گئے لنک سے رابطہ کریں۔ یہ سہولت فون ایپ میں نہیں ہے۔',
      },
      {
        heading: 'بچے',
        text: 'یہ ایپ ہر عمر کے لیے مناسب ہے اور بچوں سمیت کسی سے بھی معلومات جمع نہیں کرتی۔',
      },
      {
        heading: 'معلومات رکھنا اور مٹانا',
        text: 'ایپ سے ہمارے پاس کوئی ذاتی معلومات نہیں آتیں، اس لیے ہمارے پاس مٹانے کے لیے کچھ نہیں۔ ایپ حذف کرنے سے اس کی ترتیبات آپ کے آلے سے ختم ہو جاتی ہیں۔ براؤزر کا ڈیٹا صاف کرنے سے ویب سائٹ کی ترتیبات ختم ہو جاتی ہیں۔',
      },
      {
        heading: 'تبدیلیاں اور رابطہ',
        text: 'اگر یہ پالیسی بدلی تو نیا متن نئی تاریخ کے ساتھ یہیں دکھایا جائے گا۔ رازداری سے متعلق سوال کے لیے نیچے دیے گئے لنک سے رابطہ کریں۔ وہ صفحہ عوامی ہے، اس لیے وہاں نجی معلومات نہ لکھیں۔',
      },
    ],
    contactLabel: 'ہم سے رابطہ کریں',
  },
};

const support: Readonly<Record<UiLanguage, LegalPage>> = {
  en: {
    title: 'Help and support',
    sections: [
      {
        heading: 'Report a problem or ask a question',
        text: 'Tell us what you were doing, the Surah and ayah, and your phone model. If you found a mistake in the Arabic text, a translation or a grammar note, please include the word so we can check it.',
      },
      {
        heading: 'Change the language, font or text size',
        text: 'Open Settings from the bar at the bottom. You can also choose a different Urdu translation, or switch between light and dark.',
      },
      {
        heading: 'Use the app offline',
        text: 'The phone app includes all 114 Surahs, so it needs no internet connection.',
      },
    ],
    contactLabel: 'Contact us',
  },
  ur: {
    title: 'مدد اور رابطہ',
    sections: [
      {
        heading: 'مسئلہ بتائیں یا سوال پوچھیں',
        text: 'ہمیں بتائیں کہ آپ کیا کر رہے تھے، کون سی سورت اور آیت تھی، اور آپ کا فون کون سا ہے۔ اگر عربی متن، ترجمے یا قواعد کی وضاحت میں غلطی نظر آئے تو وہ لفظ ضرور لکھیں تاکہ ہم اسے جانچ سکیں۔',
      },
      {
        heading: 'زبان، فونٹ یا متن کا سائز بدلیں',
        text: 'نیچے کی پٹی سے ترتیبات کھولیں۔ وہاں آپ دوسرا اردو ترجمہ یا ہلکی اور گہری تھیم بھی منتخب کر سکتے ہیں۔',
      },
      {
        heading: 'انٹرنیٹ کے بغیر استعمال',
        text: 'فون ایپ میں تمام ۱۱۴ سورتیں شامل ہیں، اس لیے اسے انٹرنیٹ کی ضرورت نہیں۔',
      },
    ],
    contactLabel: 'ہم سے رابطہ کریں',
  },
};

export type LegalPageId = 'privacy' | 'support';

export function getLegalPage(page: LegalPageId, language: UiLanguage): LegalPage {
  return (page === 'privacy' ? privacy : support)[language];
}
