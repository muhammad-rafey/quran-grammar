import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getLegalPage, supportUrl, type LegalPageId } from '@quran-grammar/core';
import { BackBar } from '@/components/back-bar';
import { Action, Label, Section, useOpenLink } from '@/components/study-ui';
import { useInterface } from '@/state/preferences-provider';
import { useStackBack } from '@/state/use-back';

/** Settings → About → Privacy policy / Help and support: bundled text, so it also opens offline. */
export function LegalScreen({ page }: { page: LegalPageId }) {
  const { language } = useInterface();
  const insets = useSafeAreaInsets();
  const close = useStackBack();
  const openLink = useOpenLink();
  const content = getLegalPage(page, language);
  return (
    <View style={{ flex: 1 }}>
      <BackBar onBack={close} title={content.title} />
      <ScrollView
        testID={`${page}-page`}
        contentContainerStyle={{
          padding: 18,
          paddingBottom: Math.max(insets.bottom, 20),
          gap: 16,
          width: '100%',
          maxWidth: 760,
          alignSelf: 'center',
        }}
      >
        {content.updated ? <Label muted>{content.updated}</Label> : null}
        {content.sections.map((section) => (
          <Section key={section.heading} title={section.heading}>
            <Label>{section.text}</Label>
          </Section>
        ))}
        <Action quiet onPress={() => openLink(supportUrl)}>
          {content.contactLabel}
        </Action>
      </ScrollView>
    </View>
  );
}
