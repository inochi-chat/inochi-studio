
import { createAxisRow } from "./axis-row.js?v=800";

export function createPositionEditor(object, onChange) {
  const group = document.createElement("div");
  group.className = "property-group";

  const heading = document.createElement("h3");
  heading.textContent = "位置";

  group.appendChild(heading);

  ["X", "Y", "Z"].forEach((axis, index) => {
    const key = axis.toLowerCase();

    group.appendChild(
      createAxisRow({
        label: axis,
        value: object.position[key],
        min: -5,
        max: 5,
        step: 0.01,
        buttonStep: 0.1,
        onInput(value) {
          object.position.setComponent(index, value);

          if (onChange) {
            onChange(object);
          }
        }
      })
    );
  });

  return group;
}
