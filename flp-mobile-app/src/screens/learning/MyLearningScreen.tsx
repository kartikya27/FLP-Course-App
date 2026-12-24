import { Text } from 'react-native';
import { useMyCourses } from '../../lib/courses';
import { CourseList } from '../../ui/CourseList';
import { Screen } from '../../ui/Screen';
import { typography } from '../../ui/theme';

export function MyLearningScreen() {
  const courses = useMyCourses();

  return (
    <Screen>
      <Text style={typography.title}>My Learning</Text>
      <CourseList
        query={courses}
        emptyText="Courses you buy or get from FLP will appear here."
        detail={course =>
          course.expiresAt ? `Access until ${new Date(course.expiresAt).toLocaleDateString()}` : null
        }
      />
    </Screen>
  );
}
