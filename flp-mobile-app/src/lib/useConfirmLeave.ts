import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import type { AppStackParamList } from '../navigation/types';

type Navigation = Pick<NativeStackNavigationProp<AppStackParamList>, 'addListener' | 'dispatch'>;

// Asks before leaving a screen with unsaved work (back button, swipe or header back).
// Call allowLeave() right before navigating away on purpose, e.g. after saving.
export function useConfirmLeave(
  navigation: Navigation,
  shouldConfirm: boolean,
  copy: { title: string; message: string },
) {
  const confirm = useRef(shouldConfirm);
  const allowed = useRef(false);
  const { title, message } = copy;

  useEffect(() => {
    confirm.current = shouldConfirm;
  }, [shouldConfirm]);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', e => {
        if (!confirm.current || allowed.current) return;
        e.preventDefault();
        Alert.alert(title, message, [
          { text: 'Keep editing', style: 'cancel' },
          { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
        ]);
      }),
    [navigation, title, message],
  );

  return useCallback(() => {
    allowed.current = true;
  }, []);
}
