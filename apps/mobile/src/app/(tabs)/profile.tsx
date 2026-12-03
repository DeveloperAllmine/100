import { UserProfile } from '@/components/user-profile';
import { useUser } from '@/lib/auth';

export default function MyProfileScreen() {
  const me = useUser();
  return me ? <UserProfile id={me.id} /> : null;
}
