
import * as THREE from "three";

import { createAxisRow } from "./axis-row.js?v=800";

export function createRotationEditor(object, onChange) {
  const group = document.createElement("div");
  group.className = "property-group";

  const heading = document.createElement("h3");
  heading.textContent = "回転（度）";

  group.appendChild(heading);

  ["X", "Y", "Z"].forEach((axis, index) => {
    const key = axis.toLowerCase();

    group.appendChild(
      createAxisRow({
        label: axis,
        value: THREE.MathUtils.radToDeg(object.rotation[key]),
        min: -180,
        max: 180,
        step: 1,
        buttonStep: 5,
        decimals: 0,
        onInput(value) {
          object.rotation.setComponent(
            index,
            THREE.MathUtils.degToRad(value)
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
