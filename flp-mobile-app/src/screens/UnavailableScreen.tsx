import { WifiOff } from 'lucide-react-native';
import { useState } from 'react';
import { useSession } from '../state/session';
import { Button } from '../ui/Button';
import { StatusLayout } from './StatusScreens';

export function UnavailableScreen() {
  const refreshProfile = useSession(s => s.refreshProfile);
  const signOut = useSession(s => s.signOut);
  const [retrying, setRetrying] = useState(false);

  const retry = async () => {
    setRetrying(true);
    try {
      await refreshProfile();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <StatusLayout
      icon={WifiOff}
      title="Can't reach FLP right now"
      message="Check your internet connection and try again. You're still logged in."
    >
      <Button title="Try again" onPress={retry} loading={retrying} />
      <Button title="Log out" variant="ghost" onPress={signOut} />
    </StatusLayout>
  );
}
