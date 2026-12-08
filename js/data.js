/* 歌曲資料：歌詞、音訊檔、同步時間（依樂譜小節數與音訊實際起唱／收尾時間推算） */
window.SONGS = {
  anthem: {
    id: 'anthem',
    num: '01',
    title: { zh: '楊梅高中校歌', en: 'Yangmei High School Anthem' },
    credit: { zh: '史振鼎 詞・李永剛 曲', en: 'Lyrics: Shih Chen-ting · Music: Li Yung-kang' },
    facts: [
      { k: { zh: '調性', en: 'Key' }, v: { zh: 'F 大調（一個降記號）', en: 'F major (one flat)' } },
      { k: { zh: '拍號', en: 'Time' }, v: { zh: '4/4 拍', en: '4/4' } },
      { k: { zh: '速度', en: 'Tempo' }, v: { zh: '約每分鐘 120 拍', en: '≈ 120 BPM' } },
      { k: { zh: '力度', en: 'Dynamics' }, v: { zh: 'mf 開始 → ff 結尾', en: 'mf → ff ending' } },
      { k: { zh: '長度', en: 'Length' }, v: { zh: '19 小節・約 42 秒', en: '19 bars · ~42 s' } }
    ],
    startNote: { zh: '起音：A（La）', en: 'Starting note: A' },
    pitch: { tonic: [349.23, 440.0, 523.25], start: 440.0 }, // F 大三和弦 + 起音 A4
    score: 'assets/scores/anthem-score.png',
    pdf: 'assets/scores/anthem-score.pdf',
    versions: [
      { id: 'mixed', label: { zh: '男女合聲', en: 'Mixed' }, file: 'assets/audio/anthem-mixed.m4a', sync: true },
      { id: 'male', label: { zh: '男聲', en: 'Male' }, file: 'assets/audio/anthem-male.m4a', sync: true },
      { id: 'female', label: { zh: '女聲', en: 'Female' }, file: 'assets/audio/anthem-female.m4a', sync: true }
    ],
    lyrics: [
      { s: 1.8,  e: 5.83,  zh: '山光秀色，喬喬皇皇', en: 'Bright hills and lovely scenery, lofty and grand;' },
      { s: 5.83, e: 9.83,  zh: '梅崗之上，絃歌正悠揚', en: 'Upon Meigang Hill, songs of learning ring far and wide.' },
      { s: 9.83, e: 13.83, zh: '文武合一，四育並昌', en: 'Letters and arms as one, all four aims of education thrive;' },
      { s: 13.83, e: 17.83, zh: '春風煦拂，桃李競芬芳', en: 'Warm spring breezes blow, and students bloom like peach and plum.' },
      { s: 17.83, e: 23.83, zh: '我們要向下紮根，奮發圖強', en: 'We root ourselves deep and strive to grow strong;' },
      { s: 23.83, e: 29.83, zh: '我們要向上結果，凌雲志壯', en: 'We reach upward to bear fruit, our ambitions soaring to the clouds.' },
      { s: 29.83, e: 33.83, zh: '智識是希望，青年即力量', en: 'Knowledge is hope, and youth is strength;' },
      { s: 33.83, e: 40.2,  zh: '復興我文化，報國爭榮光', en: 'We revive our culture and serve our country with honor.' }
    ],
    blanks: ['秀色', '皇皇', '梅崗', '悠揚', '合一', '並昌', '春風', '芬芳', '紮根', '圖強', '結果', '志壯', '希望', '力量', '文化', '榮光'],
    tips: [
      { t: { zh: '附點節奏要分明', en: 'Crisp dotted rhythms' }, d: { zh: '開頭「山光秀色」是附點四分音符接十六分音符，唱出「長—短短」的對比，聽起來才有精神。', en: 'The opening “山光秀色” uses dotted quarter + sixteenths — make the long-short contrast clear.' } },
      { t: { zh: '中強 mf 起唱', en: 'Begin at mezzo-forte' }, d: { zh: '第一句標示 mf（中強），聲音要飽滿但保留空間，後面才有力度可以推進。', en: 'Start at mf so there is room to build later.' } },
      { t: { zh: '休止符確實換氣', en: 'Breathe at the rests' }, d: { zh: '「我們要向下紮根」「我們要向上結果」中間有八分休止符，短促停頓、快速吸氣，節奏會更有力；同時有漸強記號，一路推向「奮發圖強」「凌雲志壯」。', en: 'Eighth rests in “我們要向下紮根 / 向上結果” are quick breath points; crescendo toward the phrase ends.' } },
      { t: { zh: '重音記號 >', en: 'Accents >' }, d: { zh: '「智識是希望，青年即力量，復興我文化」多處標有重音記號，咬字要清楚、字頭要有力。', en: 'Several accents in the final section — articulate the first consonant firmly.' } },
      { t: { zh: 'ff 光榮收尾', en: 'Finish fortissimo' }, d: { zh: '最後「爭榮光」的「光」為 ff（極強）並延長三拍，保持氣息到最後，展現楊中人的氣勢！', en: 'The final “光” is ff and held for three beats — support the breath to the end.' } }
    ]
  },

  meigang: {
    id: 'meigang',
    num: '02',
    title: { zh: '梅岡寄情', en: 'Meigang Memories' },
    credit: { zh: '李子恆 詞曲・社團法人臺灣楊梅高中校友會', en: 'Words & music: Li Tzu-heng · Yangmei HS Alumni Association' },
    facts: [
      { k: { zh: '調性', en: 'Key' }, v: { zh: 'C 大調', en: 'C major' } },
      { k: { zh: '拍號', en: 'Time' }, v: { zh: '4/4 拍', en: '4/4' } },
      { k: { zh: '速度', en: 'Tempo' }, v: { zh: '約每分鐘 56 拍，抒情溫暖', en: '≈ 56 BPM, warm & lyrical' } },
      { k: { zh: '結構', en: 'Form' }, v: { zh: '16 小節・四大段', en: '16 bars · 4 sections' } },
      { k: { zh: '長度', en: 'Length' }, v: { zh: '演唱版約 74 秒', en: 'Vocal ~74 s' } }
    ],
    startNote: { zh: '起音：G（Sol）', en: 'Starting note: G' },
    pitch: { tonic: [261.63, 329.63, 392.0], start: 392.0 }, // C 大三和弦 + 起音 G4
    score: 'assets/scores/meigang-score.png',
    pdf: 'assets/scores/meigang-score.pdf',
    versions: [
      { id: 'mixed', label: { zh: '男女合聲', en: 'Mixed' }, file: 'assets/audio/meigang-mixed.m4a', sync: true },
      { id: 'male', label: { zh: '男聲', en: 'Male' }, file: 'assets/audio/meigang-male.m4a', sync: true },
      { id: 'female', label: { zh: '女聲', en: 'Female' }, file: 'assets/audio/meigang-female.m4a', sync: true },
      { id: 'inst', label: { zh: '演奏版（伴奏）', en: 'Instrumental' }, file: 'assets/audio/meigang-instrumental.m4a', sync: false }
    ],
    lyrics: [
      { s: 2.0,   e: 10.64, zh: '當我們走在雲端，更接近那藍的天', en: 'As we walk among the clouds, closer to the blue sky,' },
      { s: 10.64, e: 19.28, zh: '最高的山峰在眼前', en: 'the highest peak stands before our eyes.' },
      { s: 19.28, e: 27.92, zh: '地上的彎彎流水，他像一條銀項鍊', en: 'The winding streams below look like a silver necklace;' },
      { s: 27.92, e: 36.56, zh: '看一看山腳下，又像一座小花園', en: 'look down at the foot of the hill — like a little flower garden.' },
      { s: 36.56, e: 45.2,  zh: '我們爬得高，我們看得遠', en: 'We climb up high, we see far away,' },
      { s: 45.2,  e: 53.84, zh: '讓歡樂和美妙的歌聲，散播在山水間', en: 'letting joyful, beautiful songs spread across hills and streams.' },
      { s: 53.84, e: 62.48, zh: '你看那陽光燦爛，他曬紅了我的臉', en: 'See how brightly the sun shines, warming our faces red;' },
      { s: 62.48, e: 71.3,  zh: '我們在梅岡上，又度過快樂的一天', en: 'here on Meigang, we spend another happy day.' }
    ],
    blanks: ['雲端', '藍的天', '山峰', '流水', '銀項鍊', '山腳下', '小花園', '爬得高', '看得遠', '歡樂', '歌聲', '山水間', '陽光', '燦爛', '梅岡', '快樂'],
    tips: [
      { t: { zh: '像說話一樣輕快', en: 'Light, speech-like rhythm' }, d: { zh: '旋律多為八分與十六分音符，依照字的自然語氣唱，不要每個字都用力。', en: 'Mostly eighths and sixteenths — sing with natural speech inflection.' } },
      { t: { zh: '長音唱滿拍', en: 'Hold the long notes' }, d: { zh: '「天」「前」「鍊」「園」「間」等句尾長音，要把氣息撐到拍子結束再換氣。', en: 'Sustain phrase-ending notes (天, 前, 鍊, 園, 間) for their full value.' } },
      { t: { zh: '圓滑線一口氣', en: 'Slurs in one breath' }, d: { zh: '一個字唱兩個音的地方（如「眼」「得」「水」），用圓滑線連接，聲音要滑順不中斷。', en: 'Where one syllable spans two notes (slurs), keep the sound connected.' } },
      { t: { zh: '情緒漸漸開展', en: 'Let the mood open up' }, d: { zh: '「我們爬得高，我們看得遠」是全曲的轉折，音量與情感可逐漸放開，帶出「讓歡樂和美妙的歌聲」。', en: '“We climb high, we see far” is the turning point — gradually open up the sound.' } },
      { t: { zh: '溫暖收尾', en: 'Warm ending' }, d: { zh: '最後「又度過快樂的一天」帶著回憶與微笑的語氣收尾，最後的「天」唱滿兩拍。', en: 'Close “又度過快樂的一天” with a smile; hold the final 天 for two beats.' } }
    ]
  }
};
