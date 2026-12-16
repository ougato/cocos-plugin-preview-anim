"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const PreviewDefine_1 = require("./PreviewDefine");
class Shader {
    /**
     * 忽略引擎注入的声明，缓存实际读取时间变量的判断结果
     * @param {PreviewTypes.Shader} shader 当前渲染通道的着色器
     * @returns {boolean} 顶点或片元程序是否读取时间变量
     */
    static usesTimeUniform(shader) {
        const cached = Shader._effects.get(shader);
        if (cached !== undefined) {
            return cached;
        }
        const program = shader.glsl3 || shader.glsl1 || shader.glsl4;
        const isDynamic = [program?.vert, program?.frag].some((source) => !!source && PreviewDefine_1.PreviewDefine.TIME_USAGE.test(source.replace(PreviewDefine_1.PreviewDefine.TIME_DECLARATION, "")));
        Shader._effects.set(shader, isDynamic);
        return isDynamic;
    }
}
// 着色程序销毁后允许缓存随之回收
Shader._effects = new WeakMap();
exports.default = Shader;
