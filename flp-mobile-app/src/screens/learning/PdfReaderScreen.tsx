import { useEffect } from 'react';
import type { AppScreenProps } from '../../navigation/types';
import { PdfViewer } from '../../ui/PdfViewer';

// A PDF lesson, full screen. Pinch to zoom.
export function PdfReaderScreen({ navigation, route }: AppScreenProps<'PdfReader'>) {
  const { lessonId, title } = route.params;
  useEffect(() => {
    navigation.setOptions({ title });
  }, [navigation, title]);
  return <PdfViewer lessonId={lessonId} />;
}
