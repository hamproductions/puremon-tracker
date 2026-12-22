import { useState } from 'react';
import { FaPlus } from 'react-icons/fa6';
import { Stack } from 'styled-system/jsx';
import { Disclosure } from '~/components/admin/Disclosure';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import type { PerformanceArtist, PerformanceCatalog, PerformanceSong } from '~/types/performance';
import { EntityPicker } from '../EntityPicker';
import { ARTIST_KIND_OPTIONS } from './draft';
import type { NewArtistFields, NewSongFields } from './entryCreatorFields';
import { SelectField, TextField } from './fields';

export function CreateSongForEntry({
  value,
  onChange,
  onCreate
}: {
  value: NewSongFields;
  onChange: (value: NewSongFields) => void;
  onCreate: (song: PerformanceSong) => void;
}) {
  const [error, setError] = useState('');
  return (
    <Disclosure title="新しい楽曲をカタログに追加">
      <Stack gap="3">
        <TextField
          label="曲名"
          value={value.title}
          onChange={(title) => onChange({ ...value, title })}
        />
        <TextField
          label="読み"
          value={value.reading}
          onChange={(reading) => onChange({ ...value, reading })}
        />
        <TextField
          label="原曲アーティスト（カバーの場合）"
          value={value.originalArtist}
          onChange={(originalArtist) => onChange({ ...value, originalArtist })}
        />
        {error ? (
          <Text role="alert" color="red.11" fontSize="sm">
            {error}
          </Text>
        ) : null}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (!value.title.trim()) {
              setError('曲名を入力してください。');
              return;
            }
            onCreate({
              id: window.crypto.randomUUID(),
              title: value.title.trim(),
              reading: value.reading.trim(),
              aliases: [],
              originalArtist: value.originalArtist.trim() || undefined,
              repertoire: value.originalArtist.trim() ? 'external' : 'unknown'
            });
            onChange({ title: '', reading: '', originalArtist: '' });
            setError('');
          }}
        >
          <FaPlus />
          追加してこの項目に設定
        </Button>
      </Stack>
    </Disclosure>
  );
}

export function CreateArtistForEntry({
  members,
  value,
  onChange,
  onCreate
}: {
  members: PerformanceCatalog['members'];
  value: NewArtistFields;
  onChange: (value: NewArtistFields) => void;
  onCreate: (artist: PerformanceArtist) => void;
}) {
  const [error, setError] = useState('');
  const memberOptions = members.map((member) => ({
    id: member.id,
    label: member.name,
    detail: [member.nameKana, member.nickname].filter(Boolean).join(' · ')
  }));

  return (
    <Disclosure title="新しいアーティストを追加">
      <Stack gap="3">
        <TextField
          label="名前"
          value={value.name}
          onChange={(name) => onChange({ ...value, name })}
        />
        <SelectField
          label="種類"
          value={value.kind}
          onChange={(kind) => onChange({ ...value, kind })}
          options={ARTIST_KIND_OPTIONS}
        />
        <EntityPicker
          label="構成メンバー（登録済みの場合）"
          options={memberOptions}
          values={value.memberIds}
          onChange={(memberIds) => onChange({ ...value, memberIds })}
          multiple
          placeholder="メンバー名で検索"
        />
        {error ? (
          <Text role="alert" color="red.11" fontSize="sm">
            {error}
          </Text>
        ) : null}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (!value.name.trim() || !value.kind) {
              setError('名前と種類を入力してください。');
              return;
            }
            onCreate({
              id: window.crypto.randomUUID(),
              name: value.name.trim(),
              kind: value.kind,
              memberIds: value.memberIds
            });
            onChange({ name: '', kind: '', memberIds: [] });
            setError('');
          }}
        >
          <FaPlus />
          追加してこの項目に設定
        </Button>
      </Stack>
    </Disclosure>
  );
}
