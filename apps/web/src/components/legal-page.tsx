import { getLegalPage, getUiStrings, supportUrl, type LegalPageId } from '@quran-grammar/core';
import { drawnUrdu } from '../urdu-text';
import { useFonts } from '../use-fonts';
import { useInterfaceLanguage } from '../use-interface-language';
import { usePageTitle } from '../use-page-title';
import { useTheme } from '../use-theme';
import { LanguageButton } from './language-button';

/** The page for a public address (/privacy, /support), or null for the study app itself. */
export function legalPageAt(pathname: string): LegalPageId | null {
  const page = pathname.replace(/^\/|\/$/g, '');
  return page === 'privacy' || page === 'support' ? page : null;
}

/** The public privacy policy and support pages linked from the App Store and Google Play. */
export function LegalPage({ page }: { page: LegalPageId }) {
  useTheme();
  const interfaceLanguage = useInterfaceLanguage();
  const { language } = interfaceLanguage;
  const { urduFont } = useFonts();
  const content = getLegalPage(page, language);
  const shown = (text: string) => (language === 'ur' ? drawnUrdu(text, urduFont) : text);
  usePageTitle(content.title, language);
  return (
    <main className="legal-page ui" lang={language} dir={language === 'ur' ? 'rtl' : 'ltr'}>
      <nav>
        <a className="brand" href="/">
          <img className="brand-mark" src="/brand/logo.png" width="44" height="44" alt="" />
          <span>{getUiStrings(language).appName}</span>
        </a>
        <LanguageButton {...interfaceLanguage} />
      </nav>
      <h1>{shown(content.title)}</h1>
      {content.updated ? <p className="legal-updated">{shown(content.updated)}</p> : null}
      {content.sections.map((section) => (
        <section key={section.heading}>
          <h2>{shown(section.heading)}</h2>
          <p>{shown(section.text)}</p>
        </section>
      ))}
      <p>
        <a href={supportUrl}>{shown(content.contactLabel)}</a>
      </p>
    </main>
  );
}
