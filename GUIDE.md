# varco-sound-in-cc 사용 가이드 (한국어)

> Claude Code에서 NC AI의 **VARCO Sound** API를 슬래시 명령으로 호출해 사운드를 생성·변형하는 플러그인.

영문 README는 [README.md](README.md), 변경 이력은 [CHANGELOG.md](CHANGELOG.md) 참조.

---

## 한 줄 요약 설치

```bash
claude plugin marketplace add gmlxo76/varco-sound-in-cc
claude plugin install varco-sound@varco-sound-in-cc
```

설치 후 `/reload-plugins` 또는 Claude Code 재시작. 이어서:

```bash
/varco-sound:config sk_your_api_key_here
/varco-sound:status     # Ready: yes 확인
/varco-sound:create "어두운 동굴 속 물방울 소리"
```

---

## 무엇을 하는 플러그인인가

| 명령 | 한 줄 |
|---|---|
| `/varco-sound:status` | Node / 플러그인 버전 / API 키 상태 / 사용 준비 여부 점검. 크레딧 안 씀. |
| `/varco-sound:config` | API 키 등록·확인·삭제. |
| `/varco-sound:create` | 자연어 + 0~2개 오디오 파일을 받아 VARCO의 6개 엔드포인트 중 하나 이상을 자동으로 골라 호출. 출력의 무음 패딩도 자동 제거. **주된 작업 명령**. |
| `/varco-sound:trim` | 임의의 PCM 16-bit mono WAV에서 trailing silence 제거. VARCO 외부 WAV 정리용. v0.2.0 추가. |

`create` 안에서 에이전트가 사용자 의도와 입력 파일 개수를 보고 `text2sound` / `variation` / `mono2stereo` / `looping` / `conversion` / `enhance` 중 적절한 endpoint를 골라 호출. 사용자는 endpoint 이름을 외울 필요 없음.

---

## 사전 요구사항

| 항목 | 최소 / 조건 |
|---|---|
| Node.js | 18.18 이상 (내장 `fetch` 사용) |
| VARCO API 키 | `api.varco.ai`에서 발급. `openapi_key` 헤더로 사용 |
| Claude Code | 플러그인 지원 버전 |
| Codex CLI / Python | **불필요** |

---

## API 키 등록 두 가지 방법

**방법 1 — 슬래시 명령으로 저장** (대화형)
```bash
/varco-sound:config sk_xxxxxxxxxxxxxxxxxxxx
```
저장 위치:
- Windows: `%APPDATA%\varco-sound-in-cc\config.json`
- macOS / Linux: `$XDG_CONFIG_HOME/varco-sound-in-cc/config.json` 또는 `~/.config/varco-sound-in-cc/config.json`
- 파일 권한: POSIX에선 0600.

**방법 2 — 환경변수** (CI / 자동화용)
```bash
export VARCO_OPENAPI_KEY=sk_xxxxxxxxxxxxxxxxxxxx
```

**우선순위**: 환경변수가 config 파일을 항상 이깁니다.

---

## `/varco-sound:create` 예시 모음

### 0개 입력 — 텍스트로 새 사운드 생성

```bash
/varco-sound:create "어두운 동굴 속 물방울 떨어지는 소리"
# → text2sound

/varco-sound:create "공포 BGM, 끊김 없이 루프되게"
# → text2sound → looping (체이닝)

/varco-sound:create "풍선 터지는 소리, 5개 변형"
# → text2sound num_sample=5
```

### 1개 입력 — 기존 파일 변형

```bash
/varco-sound:create wind.wav "노이즈 빼줘"
# → enhance

/varco-sound:create wind.wav "끊김 없이 루프되게"
# → looping

/varco-sound:create wind.wav "모노라서 평면적이야 입체감 줘"
# → mono2stereo

/varco-sound:create wind.wav "베리에이션 5개"
# → variation num_sample=5

/varco-sound:create wind.wav "노이즈 빼고 루프되게"
# → enhance → looping (품질 우선 순서로 자동 정렬)
```

### 2개 입력 — 스타일 전이

```bash
/varco-sound:create source.wav reference.wav "톤을 ref처럼"
# → conversion (ratio=1.0)

/varco-sound:create source.wav reference.wav "원본 유지하면서 살짝만"
# → conversion ratio=0.5

/varco-sound:create source.wav reference.wav "완전히 다른 톤으로 + 노이즈 제거"
# → conversion ratio=1.5 enhance=true
```

### 명시적 endpoint 이름 사용

자연어가 모호하면 endpoint 이름을 직접 적어도 됨:

```bash
/varco-sound:create wind.wav "variation 5개"
# → variation (이름 매칭이 의도 추론보다 우선)
```

---

## 한국어 의도 키워드 (자동 라우팅 기준)

| Endpoint | 한국어 키워드 |
|---|---|
| `looping` | 루프, 끊김 없이, 반복, 무한 |
| `mono2stereo` | 스테레오, 입체감, 공간감 |
| `enhance` | 노이즈, 잡음, 깨끗, 클린 |
| `variation` | 베리에이션, 여러 버전, 다양하게, 변형 |
| `conversion` | 톤, 스타일, 이거처럼, ref처럼 |

새 키워드는 [`skills/create/SKILL.md`](skills/create/SKILL.md) 한 줄 추가로 확장 가능 (코드 수정 불필요).

---

## 출력 파일 규칙

| 상황 | 결과 |
|---|---|
| `--output assets/sfx/cave.wav` 같이 자연어로 명시 | 정확히 그 경로에 저장 |
| 미명시 | `./varco-sounds/<UTC-타임스탬프>-<n>.wav` |
| `num_sample > 1`인데 단일 `--output foo.wav` | `foo_1.wav, foo_2.wav, ...` 접미사 자동 |
| 같은 경로에 파일이 이미 있음 | `foo.wav` → `foo-v2.wav`, `foo-v3.wav` 자동 |

체이닝 중간 산출물은 `.varco-tmp/<UTC>-<랜덤6자리>/`에 임시 저장. 성공 시 삭제, 실패 시 보존(재시도 시 입력으로 사용 가능).

---

## 자주 묻는 문제

**Q. `Ready: no`가 나와요.**
→ API 키가 등록 안 됨. `/varco-sound:config sk_...` 실행 또는 `VARCO_OPENAPI_KEY` 환경변수 설정.

**Q. 401 / 403이 떨어져요.**
→ 키가 잘못됐거나 만료. `/varco-sound:config <new-key>`로 재등록.

**Q. 400이 떨어져요.**
→ prompt가 너무 짧거나 형식 문제. VARCO 응답 본문을 그대로 stderr로 노출하므로 그걸 보고 수정.

**Q. 체이닝 중간에 실패했어요.**
→ 에이전트가 임시 폴더 경로를 알려줌. 그 파일을 입력으로 `/varco-sound:create <임시파일> "..."` 다시 호출하면 이어서 진행 가능.

**Q. mp3 / flac도 입력으로 되나요?**
→ `.wav` / `.mp3` / `.flac` / `.ogg` 표준 지원. `.m4a` / `.opus`는 시도하지만 VARCO가 거절할 수 있음 (경고 표시).

**Q. 이미지로 사운드 만들기 안 되나요?**
→ VARCO Sound GUI(sound.varco.ai)는 됩니다만 B2B API는 텍스트 입력만 받습니다. 풀 출시(2026 H1) 때 API에 추가될 가능성 있음.

---

## 자동 무음 제거 (v0.2.0)

VARCO `text2sound` / `variation` 응답은 prompt가 어떻든 항상 ~10초 고정 길이 WAV이고, 짧은 사운드는 앞에 놓이고 뒤 8~9초는 zero-padded silence입니다. 플러그인이 모든 출력 직후 자동으로 그 무음을 잘라냅니다 (-60 dBFS, 50ms tail). 트림이 실제로 일어나면 `TRIMMED: <bytes> → <bytes>` 한 줄이 추가로 출력됩니다.

- **원본 그대로 받고 싶으면**: 자연어에 "원본 그대로" / "trim 하지마" / "padding 살려" 적으면 SKILL.md가 `--no-trim-silence` 자동 추가
- **덜 잘라**: "tail 200ms 살려" → `--silence-tail-ms 200`. "더 보수적" → `--silence-threshold-db -70`
- **더 잘라**: "더 깔끔하게" → `--silence-threshold-db -50` 또는 `-40`

VARCO 안 거친 WAV를 직접 다듬고 싶으면 `/varco-sound:trim path/to/your.wav` 또는 `/varco-sound:trim in.wav out.wav` (입력 보존).

## 한계 (의도적)

- 이미지/영상 → 사운드 입력 없음 (GUI 전용)
- 멀티트랙 분리 출력 없음 (API는 mixed audio만 반환)
- 작업 큐 / polling / 웹훅 없음 (API는 동기)
- 크레딧 잔액 조회 없음 (API에 노출 안 됨)
- 배치 오케스트레이터(sound-pipeline) 없음 (v0.2 이후로 미룸)
- 자동 fade / normalize / 포맷 변환 없음 (사용자가 따로 처리)
- trim-silence는 PCM 16-bit mono WAV만 지원 (v0.2.x). 스테레오 / 24-bit / float / MP3 / FLAC은 exit 8. v0.2.1+에 확장 예정.

---

## 비용

VARCO 측 가격 (베타 2026-01 시점):
- 무료 가입 시 2,000 크레딧
- Plus: 월 22,000원 / 10,000 크레딧
- Premium: 월 110,000원 / 50,000 크레딧

각 dispatcher 호출 = 1 호출. 체이닝 3단계 = 3 호출. 크레딧 소비량은 endpoint마다 다름 — 자세한 건 VARCO 공식 가격표 참조.

플러그인이 사전 잔액 체크 불가능(API에 없음). 잔액 부족 시 VARCO의 응답을 그대로 노출.

---

## 개발 / 기여

```bash
git clone https://github.com/gmlxo76/varco-sound-in-cc.git
cd varco-sound-in-cc
npm test                    # 단위 테스트
npm run validate:plugin     # 플러그인 메타데이터 검증
npm run status              # 디스패처 status 스모크
```

PR 환영. 의도 키워드 추가 같은 작은 PR도 좋습니다 — `skills/create/SKILL.md` 한 줄만 늘리면 됨.

라이선스: Apache-2.0. NCSoft / NC AI와 무관한 독립 구현.
