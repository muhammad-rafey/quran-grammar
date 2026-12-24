import { Component, type ReactNode } from 'react';
import { getUiStrings } from '@quran-grammar/core';
import { reportError } from '../error-reports';
import { useInterfaceLanguage } from '../use-interface-language';

/** Shows a message instead of an empty page when drawing the page fails, and reports the failure. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    reportError(error, 'screen');
  }

  render() {
    return this.state.failed ? (
      <ErrorPage
        onRetry={() =>
          this.setState({ failed: false }, () => document.getElementById('main')?.focus())
        }
      />
    ) : (
      this.props.children
    );
  }
}

/** Leaves the place in the address: if that is what fails, it would fail again. */
function openFatihah() {
  history.replaceState(null, '', '/#surah=1');
  location.reload();
}

function ErrorPage({ onRetry }: { onRetry: () => void }) {
  const { language } = useInterfaceLanguage();
  const ui = getUiStrings(language);
  return (
    <main>
      <div
        className="load-state crash-page ui"
        lang={language}
        dir={language === 'ur' ? 'rtl' : 'ltr'}
        role="alert"
      >
        <h1>{ui.crashTitle}</h1>
        <p>{ui.crashHelp}</p>
        <div className="load-state-actions">
          <button type="button" className="action" onClick={onRetry}>
            {ui.retry}
          </button>
          <button type="button" className="action quiet" onClick={openFatihah}>
            {ui.openFatihah}
          </button>
        </div>
      </div>
    </main>
  );
}
