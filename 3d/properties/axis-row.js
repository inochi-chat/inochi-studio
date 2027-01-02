
// 位置・回転・サイズ共通の調整行。
// 数値入力に加えて、−／＋ボタンとスライダーで調整できる。
// スマホで数字を打たずに、見た目で少しずつ動かすための部品。

export function createAxisRow({
  label,
  value,
  min,
  max,
  step,
  buttonStep,
  decimals = 2,
  onInput
}) {
  const wrapper = document.createElement("div");
  wrapper.style.marginBottom = "10px";

  const row = document.createElement("div");
  row.className = "property-row";
  row.style.display = "flex";
  row.style.alignItems = "center";
  row.style.gap = "6px";

  const labelElement = document.createElement("label");
  labelElement.textContent = label;
  labelElement.style.minWidth = "18px";

  const input = document.createElement("input");
  input.type = "number";
  input.step = String(step);
  input.style.flex = "1";
  input.style.minWidth = "0";

  const slider = document.createElement("input");
  slider.type = "range";
  slider.step = String(step);
  slider.style.width = "100%";
  slider.style.minHeight = "36px";
  slider.style.touchAction = "pan-y";
  slider.setAttribute("aria-label", `${label} スライダー`);

  let current = value;

  function format(v) {
    return Number(v.toFixed(decimals));
  }

  function sync() {
    input.value = format(current);

    // 現在値が範囲外でもスライダーが端に張り付かないよう範囲を広げる。
    slider.min = String(Math.min(min, current));
    slider.max = String(Math.max(max, current));
    slider.value = String(current);
  }

  function apply(next) {
    if (!Number.isFinite(next)) return;

    current = format(next);
    sync();
    onInput(current);
  }

  function createStepButton(text, direction) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.setAttribute(
      "aria-label",
      `${label}を${direction > 0 ? "増やす" : "減らす"}`
    );
    button.style.minWidth = "44px";
    button.style.minHeight = "44px";
    button.style.fontSize = "18px";
    button.style.flexShrink = "0";

    let timer = null;
    let interval = null;

    function stop() {
      if (timer) clearTimeout(timer);
      if (interval) clearInterval(interval);
      timer = null;
      interval = null;
    }

    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      apply(current + direction * buttonStep);

      // 長押しで連続調整できるようにする。
      timer = setTimeout(() => {
        interval = setInterval(() => {
          apply(current + direction * buttonStep);
        }, 80);
      }, 400);
    });

    button.addEventListener("pointerup", stop);
    button.addEventListener("pointerleave", stop);
    button.addEventListener("pointercancel", stop);

    return button;
  }

  input.addEventListener("change", () => {
    apply(Number(input.value));
  });

  slider.addEventListener("input", () => {
    apply(Number(slider.value));
  });

  row.append(
    labelElement,
    createStepButton("−", -1),
    input,
    createStepButton("＋", 1)
  );

  wrapper.append(row, slider);
  sync();

  return wrapper;
}
