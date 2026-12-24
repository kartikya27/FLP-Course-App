import { Text } from 'react-native';
import { useTeachingCourses } from '../../lib/courses';
import { CourseList } from '../../ui/CourseList';
import { Screen } from '../../ui/Screen';
import { typography } from '../../ui/theme';

const STATUS = { draft: ' · Not published yet', published: '', archived: ' · Archived' };

export function TeachingScreen() {
  const courses = useTeachingCourses();

  return (
    <Screen>
      <Text style={typography.title}>Teaching</Text>
      <CourseList
        query={courses}
        emptyText="You have no courses yet. FLP will assign them to you."
        detail={({ studentsCount, status }) =>
          `${studentsCount} ${studentsCount === 1 ? 'student' : 'students'}${STATUS[status]}`
        }
      />
    </Screen>
  );
}
