import { DownloadCloud } from 'lucide-react-native';
import { Linking } from 'react-native';
import { Button } from '../ui/Button';
import { StatusLayout } from './StatusScreens';

// Shown when the API says this app version is too old to use (MIN_APP_VERSION).
export function UpdateRequiredScreen({ updateUrl }: { updateUrl: string | null }) {
  return (
    <StatusLayout
      icon={DownloadCloud}
      title="Please update the app"
      message="This version of the FLP app is no longer supported. Install the latest version to keep learning."
    >
      {updateUrl ? (
        <Button title="Get the update" onPress={() => Linking.openURL(updateUrl).catch(() => undefined)} />
      ) : null}
    </StatusLayout>
  );
}
