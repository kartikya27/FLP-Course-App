import { CheckCircle2 } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import type { AppScreenProps } from '../../navigation/types';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { colors, typography } from '../../ui/theme';

export function PaymentSuccessScreen({ navigation, route }: AppScreenProps<'PaymentSuccess'>) {
  const item = route.params;
  const isCourse = item.kind === 'course';

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.center}>
        <View style={styles.badge}>
          <CheckCircle2 size={56} color={colors.success} />
        </View>
        <Text style={[typography.title, styles.title]}>{isCourse ? "You're enrolled!" : "You're booked!"}</Text>
        <Text style={styles.subtitle}>{item.title}</Text>
        <Text style={styles.note}>
          {isCourse
            ? 'All lessons are unlocked. Your progress is saved as you go.'
            : "We'll show a Join button 10 minutes before the class starts."}
        </Text>
      </View>
      {item.kind === 'course' ? (
        <>
          <Button title="Start learning" onPress={() => navigation.replace('CoursePlayer', { slug: item.slug })} />
          <Button
            title="Go to My Courses"
            variant="ghost"
            onPress={() => navigation.navigate('Tabs', { screen: 'MyCourses' })}
          />
        </>
      ) : (
        <>
          <Button title="View class" onPress={() => navigation.replace('LiveClass', { id: item.liveClassId })} />
          <Button title="Back to home" variant="ghost" onPress={() => navigation.navigate('Tabs', { screen: 'Home' })} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  badge: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: { textAlign: 'center' },
  subtitle: { fontSize: 17, fontWeight: '600', color: colors.text, textAlign: 'center' },
  note: { fontSize: 15, color: colors.textSecondary, textAlign: 'center', marginTop: 12, lineHeight: 21 },
});
