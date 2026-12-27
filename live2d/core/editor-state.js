
export function createEditorState() {
  return {
    // エディター状態
    initialized: false,

    // キャンバス
    canvas: null,
    context: null,

    // 画像
    image: null,
    images: [],

    // パーツ
    parts: [],
    selectedPartId: null,

    // 複数選択 (?v=8900)。保存・Undo履歴には入れない
    multiSelectMode: false,
    multiSelectedPartIds: [],

    // ツール
    activeTool: "select",

    // カメラ
    zoom: 1,
    panX: 0,
    panY: 0,

    // メッシュ
    meshes: [],

    // デフォーマ
    deformers: [],

    // パラメータ
    parameters: [],

    // 表情プリセット
    expressions: [],
    
    // アニメーション
    animations: [],
    currentAnimationId: null,

    // タイムライン
    currentFrame: 0,
    playback: false,

    // 編集履歴
    history: [],
    historyIndex: -1,

    // プロジェクト
    project: {
      name: "Untitled Model",
      version: 1,
      modified: false
    },

    // UI
    panels: {
      parts: true,
      properties: true,
      parameters: true,
      timeline: true
    }
  };
}
