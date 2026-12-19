/** The squashed migrations, in no journal: their tags (backups name them) and
 *  each file's sha256 (installs record them). Frozen. A squash adds its line
 *  here (docs/OPS.md § Migration squashes). */
import v09Line from "./v09-line-migrations.json";

/** The v0.9 line's tags, in journal order. Both dialects share them. */
export const V09_LINE_TAGS: readonly string[] = v09Line.map((m) => m.tag);

/** The last of them: the schema every install this release upgrades is at. */
export const SQUASHED_LINE_TIP = "0048_v0113_vanguard_returns";

export type SquashedLine = {
  /** File hash → tag of the v0.9 line. An install this release upgrades
   *  has recorded exactly these. */
  readonly line: Readonly<Record<string, string>>;
  /** File hash → tag (or era) of older releases, for the refusal's words. */
  readonly older: Readonly<Record<string, string>>;
};

const byHash = (dialect: "pg" | "sqlite") =>
  Object.fromEntries(v09Line.map((m) => [m[dialect], m.tag]));

// Each release line's baseline is the first migration its installs record.
const PG_BASELINES: Record<string, string> = {
  "952dea4c31cf5524148c004239222928a754785719f49651e2b83784d474a22b":
    "v0.7_final",
  "08f641ca8ae0681a1e836dab77b0421bbb6949d68ac04d115b1f58539e32a3d0":
    "v0.6_final",
};
const SQLITE_BASELINES: Record<string, string> = {
  d5e756dfba50565e0e9bc6be6e0c077c24fd774a2b008f03f8fced0b9e40c774:
    "0000_v8_initial_schema",
  dc91abbd28dd17fc654c9712fb27ce8f922708ccaaad7a4d68acbc19d8a7c685:
    "v0.7_final",
  d640cf13da448193bc3cd36084a9495bf8f826d3a3df15f0cfe4acfb6776c2d3:
    "v0.6_final",
};

/** The v0.8 line on PostgreSQL, its pre-release builds' 0004–0011 included. */
const V08_PG_MIGRATIONS: Record<string, string> = {
  a626ffc04645cdc4d3a28b0793d380796c27be18d954ba22b62514018d595d5f:
    "0000_v8_initial_schema",
  fcdc386e4feec343e36bf406408b945085d25e3ab894400c35380eae6f089db1:
    "0001_nappy_blade",
  "1e41b0bc9dffb0f161e934366d6bca24f7eb760c2a36dfa1089570c8c5a264f7":
    "0002_talented_monster_badoon",
  "3885f68b63400bafa5255385298f696ac03762bde8d62f63d10eafdfd87ab59d":
    "0003_past_rhodey",
  "604efb62e506b15c0e4fb1badcd39e8322e6029754caeb07aa655d9883d40995":
    "0004_simple_rogue",
  "0fdbea5668319cde21964cdc4731467be705ca30948d1277d751f0b2600213c2":
    "0005_light_prima",
  bf1ae798460566c4643eaa7513f73346fa19db826e20c822fbb748b2f44caad0:
    "0006_empty_zarda",
  a67207de4f5756238733969d786dd6b3e50425e0cdb7806c709af5c8d723ea6a:
    "0007_bizarre_zarek",
  "20aa1a547298db796e508d3f2a3b89e8e288e8926ea5c44d662831f03efbddb8":
    "0008_worthless_talisman",
  "714af5cf53b1209c1ce826835d770efa3f119848479cd8bb0c0d8d050644af2b":
    "0009_icy_black_cat",
  "540178c73bb2f46266a77e5b57eafab7f90913c3641fe03ab0fb2d1bfecccca0":
    "0010_red_ink",
  "5d38e8c357c954874148fe4052d3dff8a10ca116b2f873fb09a432526c3bb178":
    "0011_lumpy_maximus",
  da6dbae6f960a0e17c5d3810ad13a8971de5de1782b171d8249107e3d75ff3a7:
    "0004_v085_investments",
  b9e85651c61ef84f14d47c010ce6eebd53291b32401381f8445d340924a7886d:
    "0005_v086_schema_cleanup",
  "410f5133c53ca099b8a7e996a5f490795aeadf37fb76e8a896af234a60387964":
    "0006_v088_holding_periods",
  "18d3b73b7b2f4b5b517acf2bace36352da2177adda54e886e13b407cce3e23e7":
    "0007_v088_drop_account_holdings",
  "557d5cbc5313ee2ca388e2c5d9fbf5c03d3f0794968b4f313778389a987b5a61":
    "0008_v088_paycheck_earnings",
  "79acc58519aec1a6bbb497fca3bd5691f987ae6f4351b3eca06174db040571e8":
    "0009_v0810_profile_sets",
  "63fc76f959fa22a150d4f8227fe4cdd898f2cc8eee5ecf11a049659dd67ad92d":
    "0010_v0810_holding_period_parts",
  "0366e7ae1b9763c3f54b88688d82045f70e204c8817fbad10ce68c9d9e4e975c":
    "0011_v0811_rmd_excess_target",
  "887f50d59ffe2a1e15e321d1116a106d652e8ac4ad96ec0c3d7a5db112690651":
    "0012_v0814_perf_annotations",
};

export const SQUASHED_PG: SquashedLine = {
  line: byHash("pg"),
  older: { ...PG_BASELINES, ...V08_PG_MIGRATIONS },
};
export const SQUASHED_SQLITE: SquashedLine = {
  line: byHash("sqlite"),
  older: SQLITE_BASELINES,
};
