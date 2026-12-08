import { useId, useState } from 'react';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Text } from '~/components/ui/text';
import type {
  PerformanceCatalog,
  PerformanceCostume,
  PerformanceCostumeAssignment
} from '~/types/performance';
import { EntityPicker } from './EntityPicker';

interface CostumeEditorProps {
  assignments: PerformanceCostumeAssignment[];
  costumes: PerformanceCostume[];
  members: PerformanceCatalog['members'];
  onAssignmentsChange: (
    assignments: PerformanceCostumeAssignment[],
    costumes: PerformanceCostume[]
  ) => void;
  onCostumesChange: (costumes: PerformanceCostume[]) => void;
}

function normalizeName(name: string) {
  return name.normalize('NFKC').trim().toLocaleLowerCase();
}

export function CostumeEditor({
  assignments,
  costumes,
  members,
  onAssignmentsChange,
  onCostumesChange
}: CostumeEditorProps) {
  const id = useId();
  const [name, setName] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const memberOptions = members.map((member) => ({
    id: member.id,
    label: member.name
  }));
  const suggestions = [
    ...new Map(
      costumes
        .filter((costume) => costume.name.trim())
        .map((costume) => [normalizeName(costume.name), costume.name])
    ).values()
  ];

  function addAssignment() {
    const nextName = name.trim();
    if (!nextName) {
      setError('衣装名を入力してください。');
      return;
    }
    const costume = costumes.find(
      (candidate) => normalizeName(candidate.name) === normalizeName(nextName)
    );
    const nextCostume = costume ?? {
      id: window.crypto.randomUUID(),
      name: nextName
    };
    if (assignments.some((assignment) => assignment.costumeId === nextCostume.id)) {
      setError(
        'この衣装はすでに設定されています。対象メンバーは、追加済みの衣装の欄で変更してください。'
      );
      return;
    }
    const nextCostumes = costume ? costumes : [...costumes, nextCostume];
    if (!costume) onCostumesChange(nextCostumes);
    onAssignmentsChange(
      [...assignments, { costumeId: nextCostume.id, memberIds: [...memberIds] }],
      nextCostumes
    );
    setName('');
    setMemberIds([]);
    setError('');
  }

  function updateAssignment(index: number, changes: Partial<PerformanceCostumeAssignment>) {
    onAssignmentsChange(
      assignments.map((assignment, currentIndex) =>
        currentIndex === index ? { ...assignment, ...changes } : assignment
      ),
      costumes
    );
  }

  return (
    <Stack gap="3" minW="0">
      <Grid gap="3" columns={{ base: 1, md: 2 }}>
        <Stack gap="1.5" minW="0">
          <styled.label htmlFor={`${id}-name`} fontSize="sm" fontWeight="semibold">
            衣装名
          </styled.label>
          <Input
            id={`${id}-name`}
            list={`${id}-suggestions`}
            value={name}
            onChange={(event) => {
              setName(event.currentTarget.value);
              setError('');
            }}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.nativeEvent.isComposing &&
                event.nativeEvent.keyCode !== 229
              ) {
                event.preventDefault();
                addAssignment();
              }
            }}
            placeholder="登録済みの衣装を選択、または名前を入力"
            autoComplete="off"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            h="11"
            minH="11"
          />
          <datalist id={`${id}-suggestions`}>
            {suggestions.map((suggestion) => (
              <option key={suggestion} value={suggestion} />
            ))}
          </datalist>
        </Stack>
        <EntityPicker
          label="対象メンバー（空欄は共通）"
          options={memberOptions}
          values={memberIds}
          onChange={setMemberIds}
          multiple
          placeholder="氏名で検索"
          emptyLabel="一致するメンバーがいません"
        />
      </Grid>
      <Text color="fg.muted" fontSize="sm">
        共通の衣装より、メンバー個別の設定を優先します。
      </Text>
      {error ? (
        <Text id={`${id}-error`} role="alert" color="red.11" fontSize="sm">
          {error}
        </Text>
      ) : null}
      <Button type="button" variant="outline" onClick={addAssignment} minW="11" minH="11">
        衣装を追加
      </Button>
      {assignments.length === 0 ? (
        <Text color="fg.muted" fontSize="sm">
          衣装は設定されていません。登録済みの名前を選ぶか、新しい衣装名を入力してください。
        </Text>
      ) : (
        <Stack as="ul" gap="2" m="0" p="0" listStyle="none">
          {assignments.map((assignment, index) => {
            const costume = costumes.find((candidate) => candidate.id === assignment.costumeId);
            const costumeName = costume?.name ?? '衣装名が見つかりません';
            return (
              <Box
                as="li"
                key={assignment.costumeId}
                borderColor="board.border"
                borderTopWidth="1px"
                pt="2"
              >
                <Stack gap="2">
                  <HStack gap="2" justifyContent="space-between" alignItems="start">
                    <Text minW="0" fontSize="sm" fontWeight="semibold" overflowWrap="anywhere">
                      {costumeName}
                    </Text>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        onAssignmentsChange(
                          assignments.filter((_, currentIndex) => currentIndex !== index),
                          costumes
                        )
                      }
                      aria-label={`${costumeName}を削除`}
                      minW="11"
                      minH="11"
                    >
                      削除
                    </Button>
                  </HStack>
                  <EntityPicker
                    label={`${costumeName}の対象メンバー（空欄は共通）`}
                    options={memberOptions}
                    values={assignment.memberIds}
                    onChange={(values) => updateAssignment(index, { memberIds: values })}
                    multiple
                    placeholder="氏名で検索"
                    emptyLabel="一致するメンバーがいません"
                  />
                </Stack>
              </Box>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}
