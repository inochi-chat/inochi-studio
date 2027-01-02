
import { createAxisRow } from "./axis-row.js?v=800";

export function createScaleEditor(object, onChange) {
  const group = document.createElement("div");
  group.className = "property-group";

  const heading = document.createElement("h3");
  heading.textContent = "サイズ";

  group.appendChild(heading);

  ["X", "Y", "Z"].forEach((axis, index) => {
    const key = axis.toLowerCase();

    group.appendChild(
      createAxisRow({
        label: axis,
        value: object.scale[key],
        min: 0.01,
        max: 3,
        step: 0.01,
        buttonStep: 0.1,
        onInput(value) {
          // サイズが0や負になると形が潰れるため下限を守る。
          object.scale.setComponent(
            index,
            Math.max(0.01, value)
          );

          if (onChange) {
            onChange(object);
          }
        }
      })
    );
  });

  return group;
}
