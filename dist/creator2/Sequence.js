"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Frames_1 = require("../shared/Frames");
const PreviewDefine_1 = require("../shared/PreviewDefine");
const LegacyDefine_1 = require("./LegacyDefine");
class Frame {
    /**
     * 适配旧版帧属性，不更改原始资源
     * @param {LegacyTypes.Frame} native 引擎帧
     */
    constructor(native) {
        this.native = native;
        this.uuid = native._uuid;
        this.name = native.name;
        this.originalSize = native.getOriginalSize();
    }
    /**
     * 持有共享资源
     */
    addRef() {
        this.native.addRef();
    }
    /**
     * 归还本次加载的引用
     * @param {boolean} autoRelease 是否允许回收未缓存帧
     */
    decRef(autoRelease) {
        this.native.decRef(autoRelease);
    }
}
class Sequence {
    /**
     * 将旧版资源数据库接入公共查询缓存与并发队列
     * @param {LegacyTypes.Engine} engine 引擎模块
     * @param {LegacyTypes.Database} database 旧版资源库
     * @returns {Frames} 当前场景独享的序列服务
     */
    static create(engine, database) {
        const manager = engine.assetManager;
        const assetManager = {
            assets: manager.assets,
            /**
             * 引擎返回有效帧后才适配资源
             * @param {{ uuid: string }} request 资源请求
             * @param {LegacyTypes.Result} callback 完成通知
             */
            loadAny(request, callback) {
                manager.loadAny(request, (error, value) => {
                    if (!error
                        && engine.SpriteFrame
                        && value instanceof engine.SpriteFrame) {
                        let frame;
                        try {
                            frame = new Frame(value);
                        }
                        catch (failure) {
                            callback(failure, undefined);
                            return;
                        }
                        callback(null, frame);
                    }
                    else {
                        callback(error, undefined);
                    }
                });
            },
        };
        const adapter = {
            SpriteFrame: Frame,
            assetManager: assetManager,
            isValid: (value) => {
                if (!("spriteFrame" in value) || !(value.spriteFrame instanceof Frame)) {
                    return false;
                }
                return engine.isValid(value.spriteFrame.native, true);
            },
        };
        const messages = {
            request: (_channel, method, value) => Sequence.query(database, method, value),
        };
        return new Frames_1.default(adapter, {
            Editor: {
                Message: messages,
            },
        });
    }
    /**
     * 检查精灵是否仍指向同一个原生资源实例
     * @param {PreviewTypes.Subscription} subscription 现有订阅
     * @param {LegacyTypes.Sprite} sprite 精灵组件
     * @returns {boolean} 当前订阅是否仍可复用
     */
    static isCurrent(subscription, sprite) {
        return !subscription.stopped
            && subscription.origin instanceof Frame
            && subscription.origin.native === sprite.spriteFrame;
    }
    /**
     * 从当前绑定帧开始循环预览，绘制后恢复节点尺寸
     * @param {Frames} frames 帧加载服务
     * @param {LegacyTypes.Engine} engine 引擎接口
     * @param {LegacyTypes.Sprite} sprite 目标精灵
     * @param {(player: LegacyTypes.Player) => void} ready 序列可绘制时通知
     * @returns {PreviewTypes.Subscription} 订阅和释放句柄
     */
    static watch(frames, engine, sprite, ready) {
        const origin = sprite.spriteFrame;
        if (!origin || !engine.Sprite) {
            throw new Error("缺少起始帧");
        }
        const custom = engine.Sprite.SizeMode.CUSTOM;
        const target = {
            spriteFrame: new Frame(origin),
        };
        const onLoaded = (items) => {
            if (!engine.isValid(sprite, true) || sprite.spriteFrame !== origin) {
                stop();
                return;
            }
            const sequence = items.filter((item) => item instanceof Frame);
            const start = sequence.findIndex((item) => item.uuid === origin._uuid);
            if (start < 0 || items.length !== sequence.length) {
                stop();
                return;
            }
            let elapsed = start;
            let size;
            let mode = sprite.sizeMode;
            ready({
                /**
                 * 临时切换帧
                 * @param {number} dt 帧间隔，单位秒
                 */
                draw(dt) {
                    if (sprite.spriteFrame !== origin) {
                        return;
                    }
                    elapsed = (elapsed + dt * PreviewDefine_1.PreviewDefine.FRAME_RATE) % sequence.length;
                    size = sprite.node.getContentSize();
                    mode = sprite.sizeMode;
                    sprite.sizeMode = custom;
                    sprite.spriteFrame = sequence[Math.floor(elapsed)].native;
                },
                /**
                 * 恢复精灵的原始绑定
                 */
                restore() {
                    if (size && engine.isValid(sprite, true)) {
                        sprite.spriteFrame = origin;
                        sprite.sizeMode = mode;
                        sprite.node.setContentSize(size);
                        size = undefined;
                    }
                },
            });
        };
        const stop = frames.watch(target, onLoaded);
        return stop;
    }
    /**
     * 还原子资源的宿主路径，将目录或图集查询映射为公共格式
     * @param {LegacyTypes.Database} database 编辑器资源库
     * @param {string} method 查询类型
     * @param {unknown} value 查询参数
     * @returns {Promise<unknown>} 查询完成时返回映射结果，数据库失败时拒绝
     */
    static async query(database, method, value) {
        const db = database.remote;
        if (method === PreviewDefine_1.PreviewDefine.Query.URL && typeof value === "string") {
            const url = db.uuidToUrl(value) ?? "";
            const match = LegacyDefine_1.LegacyDefine.OWNER.exec(url);
            return match ? url.slice(0, match.index + match[0].length - 1) : url;
        }
        if (method === PreviewDefine_1.PreviewDefine.Query.INFO && typeof value === "string") {
            return Sequence.info(database, value);
        }
        if (!value
            || typeof value !== "object"
            || !("pattern" in value)
            || typeof value.pattern !== "string") {
            return [];
        }
        const pattern = value.pattern;
        const files = await new Promise((resolve, reject) => {
            database.queryAssets(pattern, LegacyDefine_1.LegacyDefine.TEXTURE, (error, result) => {
                if (error) {
                    reject(error);
                }
                else {
                    resolve(result);
                }
            });
        });
        if (!Array.isArray(files)) {
            return [];
        }
        const result = [];
        for (const file of files) {
            if (typeof file?.url === "string") {
                result.push(Sequence.info(database, file.url));
            }
        }
        return result;
    }
    /**
     * 仅读取受支持的精灵子资源
     * @param {LegacyTypes.Database} database 编辑器资源库
     * @param {string} url 主资源地址
     * @returns {object} 统一格式的主资源及子帧
     */
    static info(database, url) {
        const id = database.remote.urlToUuid(url);
        const entries = id ? database.remote.subAssetInfosByUuid(id) : undefined;
        const subAssets = [];
        if (Array.isArray(entries)) {
            for (const entry of entries) {
                if (entry?.type === PreviewDefine_1.PreviewDefine.FRAME_IMPORTER
                    && typeof entry.uuid === "string"
                    && typeof entry.url === "string") {
                    subAssets.push({
                        uuid: entry.uuid,
                        name: entry.url.slice(entry.url.lastIndexOf("/") + 1),
                        importer: entry.type,
                    });
                }
            }
        }
        return {
            url: url,
            name: url.slice(url.lastIndexOf("/") + 1),
            subAssets: subAssets,
        };
    }
}
exports.default = Sequence;
