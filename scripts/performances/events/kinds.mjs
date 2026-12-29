/** `live` is null where the sources leave open whether the group sings. Only `false` keeps an event away from the setlist search. */
export const EVENT_KINDS = {
  live: { label: 'ライブ', live: true },
  release: { label: 'リリースイベント', live: null },
  cheki: { label: 'チェキ会', live: false },
  photo: { label: '撮影会', live: false },
  sign: { label: 'サイン会', live: false },
  meet: { label: '特典会', live: false },
  talk: { label: 'トーク', live: false },
  recording: { label: '公開収録', live: false },
  media: { label: 'メディア出演', live: false },
  stage: { label: '舞台出演', live: false },
  reading: { label: '朗読劇', live: false },
  screening: { label: '上映会', live: false },
  stream: { label: '配信', live: null },
  sports: { label: '運動会', live: false },
  cafe: { label: 'コラボカフェ', live: false },
  birthday: { label: 'バースデー', live: null },
  event: { label: 'イベント', live: null }
};

export const isNeverLive = (kind) => EVENT_KINDS[kind]?.live === false;
