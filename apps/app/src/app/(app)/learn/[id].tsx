import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { getLesson } from '@familydream/content';
import { Card, EmptyState, colors, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { LessonPlayer } from '@/features/learn/LessonPlayer';
import { safe } from '@/features/shared/util';

export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, isParent } = useAuth();
  const progress = useApiQuery('learnProgress');
  const lesson = safe(() => getLesson(String(id)), undefined);

  if (!lesson) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: space.lg }}>
        <Stack.Screen options={{ title: 'Lesson' }} />
        <Card><EmptyState emoji="🔍" title="Lesson not found" body="It may have moved. Head back to pick another one." /></Card>
      </View>
    );
  }
  const done = !!progress.data?.lessons.some((l) => l.lessonId === lesson.id);
  return (
    <>
      <Stack.Screen options={{ title: lesson.title }} />
      <LessonPlayer key={lesson.id} lesson={lesson} band={isParent ? 'adult' : user?.ageBand ?? '10-13'} alreadyDone={done} />
    </>
  );
}
