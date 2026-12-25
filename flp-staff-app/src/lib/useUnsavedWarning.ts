import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { Alert } from 'react-native';

/** Asks before leaving a page with changes that are not saved. */
export function useUnsavedWarning(changed: boolean) {
  const navigation = useNavigation();

  usePreventRemove(changed, ({ data }) =>
    Alert.alert('Leave without saving?', 'Your changes will be lost.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]),
  );
}
