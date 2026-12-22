import { useEffect } from 'react';
import { getLegalPage, supportUrl, type LegalPageId } from '@quran-grammar/core';
import { useInterfaceLanguage } from '../use-interface-language';

/** The page for a public address (/privacy, /support), or null for the study app itself. */
export function legalPageAt(pathname: string): LegalPageId | null {
  const page = pathname.replace(/^\/|\/$/g, '');
  return page === 'privacy' || page === 'support' ? page : null;
}

/** The public privacy policy and support pages linked from the App Store and Google Play. */
export function LegalPage({ page }: { page: LegalPageId }) {
  const { language, changeLanguage } = useInterfaceLanguage();
  const content = getLegalPage(page, language);
  const other = language === 'ur' ? 'en' : 'ur';
  useEffect(() => {
    document.title = `${content.title} · Quran Grammar`;
  }, [content.title]);
  return (
    <main className="legal-page ui" lang={language} dir={language === 'ur' ? 'rtl' : 'ltr'}>
      <nav>
        <a href="/">Quran Grammar</a>
        <button type="button" lang={other} onClick={() => changeLanguage(other)}>
          {other === 'ur' ? 'اردو' : 'English'}
        </button>
      </nav>
      <h1>{content.title}</h1>
      {content.updated ? <p className="legal-updated">{content.updated}</p> : null}
      {content.sections.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          <p>{section.text}</p>
        </section>
      ))}
      <p>
        <a href={supportUrl}>{content.contactLabel}</a>
      </p>
    </main>
  );
}
