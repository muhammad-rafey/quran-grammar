import { View } from 'react-native';
import { BackBar } from '@/components/back-bar';
import { Action, Label } from '@/components/study-ui';
import { useInterface } from '@/state/preferences-provider';
import { useStackBack } from '@/state/use-back';

/** A link that leads nowhere in the app, e.g. an old or mistyped address. */
export default function NotFoundScreen() {
  const { ui } = useInterface();
  const close = useStackBack();
  return (
    <View style={{ flex: 1 }}>
      <BackBar onBack={close} title={ui.pageNotFound} />
      <View style={{ padding: 18, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <Label>{ui.pageNotFoundHelp}</Label>
        <Action onPress={close}>{ui.returnToStudy}</Action>
      </View>
    </View>
  );
}
