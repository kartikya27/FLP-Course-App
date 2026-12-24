import { ShieldAlert } from 'lucide-react-native';
import { useSession } from '../state/session';
import { Button } from '../ui/Button';
import { StatusLayout } from './StatusScreens';

export function BlockedScreen() {
  const signOut = useSession(s => s.signOut);

  return (
    <StatusLayout
      icon={ShieldAlert}
      tone="danger"
      title="Your account is blocked"
      message="You can't use FLP with this number right now. Please contact FLP support for help."
    >
      <Button title="Log out" variant="secondary" onPress={signOut} />
    </StatusLayout>
  );
}
