import { clamp } from './vecteurs.js';

export function createComposition({
  gl,
  fullGeometry,
  finishProgram,
  finishXY,
  finishU,
  blurProgram,
  blurXY,
  blurU,
  optical,
  project,
  canvas,
}) {
  function fullPass(program, attribute) {
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, fullGeometry);
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
  }
  function composite(buffer, bloom, contact, { cassetteDemo, inspecting }) {
    gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
    if (bloom) {
      fullPass(blurProgram, blurXY);
      gl.uniform1i(blurU.image, 0);
      gl.viewport(0, 0, buffer.smallW, buffer.smallH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer.blurred[0].target);
      gl.bindTexture(gl.TEXTURE_2D, buffer.emit);
      gl.uniform2f(blurU.stepUV, 3.3 / buffer.width, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer.blurred[1].target);
      gl.bindTexture(gl.TEXTURE_2D, buffer.blur[0]);
      gl.uniform2f(blurU.stepUV, 0, 1 / buffer.smallH);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(blurXY);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, buffer.width, buffer.height);
    fullPass(finishProgram, finishXY);
    gl.bindTexture(gl.TEXTURE_2D, buffer.color);
    gl.uniform1i(finishU.image, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, buffer.blur[1] ?? buffer.color);
    gl.uniform1i(finishU.emission, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, buffer.sampled ? buffer.depth : buffer.color);
    gl.uniform1i(finishU.depthImage, 2);
    gl.uniform1f(finishU.hasDepth, buffer.sampled ? 1 : 0);
    gl.uniform2f(finishU.pixel, 1 / buffer.width, 1 / buffer.height);
    gl.uniform1f(finishU.backdrop, cassetteDemo ? 0.42 : 0.54);
    gl.uniform1f(finishU.bloomGain, bloom ? optical.bloom * 1.07 : 0);
    gl.uniform1f(finishU.contactGain, contact ? optical.contact : 0);
    const top = project([0, 5.5, 0.35]),
      bottom = project([0, 1.91, 0.35]);
    const cabinetHeight = Math.abs(top[1] - bottom[1]) * canvas.clientHeight * 0.5;
    const distant = inspecting ? 1 - clamp((cabinetHeight - 400) / 215, 0, 1) : 0;
    gl.uniform1f(finishU.edgeGain, optical.edges - 0.46 * distant);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(finishXY);
    // None of the target textures may be bound as samplers on the next frame.
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  return { fullPass, composite };
}
