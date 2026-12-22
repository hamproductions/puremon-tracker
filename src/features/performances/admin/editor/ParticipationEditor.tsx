import { FaTrashCan } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import { PerformanceTag } from '~/features/performances/components';
import type { MemberParticipation, PerformanceCatalog } from '~/types/performance';
import { EntityPicker, type EntityOption } from '../EntityPicker';
import { PARTICIPATION_OPTIONS, eligibleAt, type EditorDraft } from './draft';
import { EvidenceEditor } from './EvidenceEditor';
import { SelectField, TextField } from './fields';

export function ParticipationEditor({
  catalog,
  draft,
  onChange
}: {
  catalog: PerformanceCatalog;
  draft: EditorDraft;
  onChange: (participation: MemberParticipation[]) => void;
}) {
  const participants = draft.performance.participation;
  const byId = new Map(participants.map((item) => [item.memberId, item]));
  const options: EntityOption[] = catalog.members
    .filter((member) => eligibleAt(member, draft.event.date) || byId.has(member.id))
    .map((member) => ({
      id: member.id,
      label: member.name,
      detail: [
        member.nameKana,
        member.joinedOn ? `加入 ${member.joinedOn}` : '',
        member.leftOn ? `卒業 ${member.leftOn}` : ''
      ]
        .filter(Boolean)
        .join(' · ')
    }));
  function setMembers(memberIds: string[]) {
    const existing = new Map(participants.map((item) => [item.memberId, item]));
    onChange(
      memberIds.map(
        (memberId) =>
          existing.get(memberId) ?? {
            memberId,
            announcedStatus: 'unknown',
            actualStatus: 'unknown',
            reason: '',
            scope: '',
            evidence: []
          }
      )
    );
  }
  function updateMember(memberId: string, changes: Partial<MemberParticipation>) {
    onChange(
      participants.map((item) => (item.memberId === memberId ? { ...item, ...changes } : item))
    );
  }
  return (
    <Stack gap="4">
      <EntityPicker
        label="対象メンバー"
        options={options}
        values={participants.map((item) => item.memberId)}
        onChange={setMembers}
        multiple
        placeholder="公演日の在籍メンバーを名前で検索"
      />
      {participants.map((participant, index) => {
        const member = catalog.members.find((candidate) => candidate.id === participant.memberId);
        if (!member) return null;
        const outside = !eligibleAt(member, draft.event.date);
        return (
          <Box
            key={participant.memberId}
            borderColor="board.border"
            borderTopWidth={index === 0 ? '0' : '1px'}
            py="3"
          >
            <Stack gap="3">
              <HStack gap="2" justifyContent="space-between" alignItems="center">
                <HStack gap="2" alignItems="center">
                  <Box
                    style={{ backgroundColor: member.color }}
                    aria-hidden="true"
                    borderRadius="full"
                    w="3"
                    h="3"
                  />
                  <Text fontWeight="semibold">{member.name}</Text>
                </HStack>
                {outside ? (
                  <PerformanceTag kind="unknown">在籍期間外・要確認</PerformanceTag>
                ) : null}
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  aria-label={`${member.name}を参加一覧から外す`}
                  onClick={() =>
                    setMembers(
                      participants
                        .filter((item) => item.memberId !== member.id)
                        .map((item) => item.memberId)
                    )
                  }
                >
                  <FaTrashCan />
                </Button>
              </HStack>
              <Grid gap="3" columns={{ base: 1, md: 2 }}>
                <SelectField
                  label="発表・予定された参加"
                  value={participant.announcedStatus}
                  onChange={(announcedStatus) => updateMember(member.id, { announcedStatus })}
                  options={[
                    { value: 'present', label: '出演予定' },
                    { value: 'absent', label: '不参加の発表' },
                    { value: 'partial', label: '一部出演の発表' },
                    { value: 'unknown', label: '不明' }
                  ]}
                />
                <SelectField
                  label="実際の参加"
                  value={participant.actualStatus}
                  onChange={(actualStatus) => updateMember(member.id, { actualStatus })}
                  options={PARTICIPATION_OPTIONS}
                />
                <TextField
                  label="公表された理由"
                  value={participant.reason}
                  onChange={(reason) => updateMember(member.id, { reason })}
                  placeholder="明示された場合のみ"
                />
                <TextField
                  label="一部参加の範囲"
                  value={participant.scope}
                  onChange={(scope) => updateMember(member.id, { scope })}
                  placeholder="確認できた区間や曲"
                />
              </Grid>
              <EvidenceEditor
                label="参加情報の根拠"
                evidence={participant.evidence}
                sources={draft.sources}
                onChange={(evidence) => updateMember(member.id, { evidence })}
              />
            </Stack>
          </Box>
        );
      })}
    </Stack>
  );
}
