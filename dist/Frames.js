"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const PreviewDefine_1 = require("./PreviewDefine");
class Frames {
    /**
     * 保存当前场景使用的引擎与资源查询接口
     * @param {PreviewTypes.Engine} cc 当前引擎模块
     * @param {PreviewTypes.Host} host 编辑器场景环境
     */
    constructor(cc, host) {
        // 主资源到路径的查询
        this._urls = new Map();
        // 按目录或图集共享一次扫描
        this._sources = new Map();
        // 仍被场景使用的帧组
        this._loaded = new Map();
        // 等待调度的查询及加载
        this._waiting = [];
        // 队列读取位置
        this._cursor = 0;
        // 正在运行的任务数
        this._running = 0;
        // 关闭后拒绝新任务
        this._closed = false;
        this._cc = cc;
        this._host = host;
    }
    /**
     * 只取末尾的数字，保留动作分隔符，避免合并不同命名的序列
     * @param {string} name 图片或图集子帧名
     * @returns {Part | null} 分组前缀、编号和动作语义
     */
    static parseName(name) {
        const match = PreviewDefine_1.PreviewDefine.FRAME_NAME.exec(name?.replace(PreviewDefine_1.PreviewDefine.PNG, "") || "");
        if (!match || /\d$/.test(match[1])) {
            return null;
        }
        const stem = match[1].replace(/([a-z])([A-Z])/g, "$1_$2").replace(/[_. -]+$/, "");
        if (PreviewDefine_1.PreviewDefine.STATIC_NAME.test(stem)) {
            return null;
        }
        return { prefix: match[1], number: Number(match[2]), animated: PreviewDefine_1.PreviewDefine.ACTION.test(stem) };
    }
    /**
     * 仅在同一来源内匹配一套动作，拒绝缺号、重号和过大的猜测序列
     * @param {Entry[]} entries 帧身份与名称
     * @param {string} url 所属图集或文件夹
     * @returns {Index} 按帧 UUID 共享的顺序表
     */
    static groupFrames(entries, url) {
        const groups = new Map();
        const index = new Map();
        for (const item of entries) {
            const part = Frames.parseName(item.name);
            if (!part
                || (!part.animated
                    && !PreviewDefine_1.PreviewDefine.DIRECTORY.test(url))) {
                continue;
            }
            let group = groups.get(part.prefix);
            if (!group) {
                group = [];
                groups.set(part.prefix, group);
            }
            group.push({
                id: item.uuid,
                number: part.number,
            });
        }
        for (const group of groups.values()) {
            if (group.length < PreviewDefine_1.PreviewDefine.MIN_FRAMES || group.length > PreviewDefine_1.PreviewDefine.MAX_FRAMES) {
                continue;
            }
            group.sort((a, b) => a.number - b.number);
            if (group.some((item, i) => i > 0 && item.number !== group[i - 1].number + 1)) {
                continue;
            }
            const ids = group.map((item) => item.id);
            for (const id of ids) {
                index.set(id, ids);
            }
        }
        return index;
    }
    /**
     * 切帧仅在同步绘制期间有效，保持原来的尺寸模式与编辑值
     * @param {PreviewTypes.Engine} cc 引擎模块
     * @param {PreviewTypes.Sprite} sprite 目标精灵
     * @param {PreviewTypes.Frame[]} frames 从第一帧开始的序列
     * @returns {PreviewTypes.Player} 只参与场景绘制的播放器
     */
    static framePlayer(cc, sprite, frames) {
        const origin = sprite.spriteFrame;
        if (!origin
            || !cc.Sprite
            || !frames.length) {
            throw new Error("缺少精灵帧");
        }
        const custom = cc.Sprite.SizeMode.CUSTOM;
        const start = Math.max(0, frames.findIndex((frame) => frame.uuid === origin.uuid));
        const transform = cc.UITransform ? sprite.node.getComponent(cc.UITransform) : null;
        if (!transform) {
            throw new Error("缺少 UITransform");
        }
        let previous = null;
        let mode = sprite.sizeMode;
        const size = transform.contentSize.clone();
        let elapsed = 0;
        return {
            sequence: true,
            /**
             * 仅在绘制期间换帧
             * @param {number} dt 本次绘制经过的秒数
             */
            draw(dt) {
                if (sprite.spriteFrame !== origin) {
                    return;
                }
                elapsed = (elapsed + dt * PreviewDefine_1.PreviewDefine.FRAME_RATE) % frames.length;
                const frame = frames[(Math.floor(elapsed) + start) % frames.length];
                if (frame === origin) {
                    return;
                }
                previous = origin;
                mode = sprite.sizeMode;
                size.set(transform.contentSize);
                sprite.sizeMode = custom;
                sprite.spriteFrame = frame;
            },
            /**
             * 还原原始帧和尺寸
             */
            restore() {
                if (!previous || !cc.isValid(sprite, true)) {
                    return;
                }
                sprite.spriteFrame = previous;
                previous = null;
                sprite.sizeMode = mode;
                transform.setContentSize(size);
            },
        };
    }
    /**
     * 订阅精灵所属序列并共享加载结果
     * @param {PreviewTypes.Sprite} sprite 绑定序列的精灵
     * @param {(frames: PreviewTypes.Frame[]) => void} notify 加载成功后的通知
     * @returns {PreviewTypes.Subscription} 可重复调用的取消句柄
     */
    watch(sprite, notify) {
        const origin = sprite.spriteFrame;
        if (!origin) {
            throw new Error("缺少序列起始帧");
        }
        let current;
        const stop = () => {
            if (cancel.stopped) {
                return;
            }
            cancel.stopped = true;
            if (current) {
                this.drop(current);
            }
        };
        const cancel = Object.assign(stop, {
            origin: origin,
            stopped: false,
            base: origin.uuid.split("@")[0],
        });
        const loadSequence = async () => {
            const ids = await this.find(origin, cancel);
            if (!ids
                || cancel.stopped
                || this._closed) {
                return;
            }
            current = this.acquire(ids);
            const frames = await current.ready;
            if (this._closed || cancel.stopped) {
                return;
            }
            if (!this._cc.isValid(sprite, true)
                || sprite.spriteFrame !== origin
                || !Frames.matchesSize(origin, frames)) {
                cancel();
                return;
            }
            notify(frames);
        };
        loadSequence().catch((error) => {
            if (!this._closed && !cancel.stopped) {
                console.warn("[preview-anim]", error);
            }
            cancel();
        });
        return cancel;
    }
    /**
     * 移除本批资源对应的路径与帧索引
     * @param {PreviewTypes.Batch} batch 资源标识与路径列表
     * @returns {(cancel: PreviewTypes.Subscription) => boolean} 判断现有订阅是否需要重建的函数
     */
    invalidate(batch) {
        const ids = new Set();
        const keys = new Set();
        const directories = [];
        for (const [id, url] of batch) {
            this._urls.delete(id);
            ids.add(id);
            keys.add(Frames.sourceKey(url));
            if (url.endsWith("/")) {
                directories.push(url);
            }
        }
        for (const key of keys) {
            this._sources.delete(key);
        }
        if (directories.length) {
            for (const key of this._sources.keys()) {
                if (directories.some((directory) => key.startsWith(directory))) {
                    keys.add(key);
                    this._sources.delete(key);
                }
            }
            this._urls.clear();
        }
        return (cancel) => ids.has(cancel.base) || (cancel.key !== undefined && keys.has(cancel.key));
    }
    /**
     * 停止当前场景的查询，清空索引并归还已加载的帧
     */
    close() {
        this._closed = true;
        this._urls.clear();
        this._sources.clear();
        for (const group of this._loaded.values()) {
            this.releaseFrames(group);
        }
        this._loaded.clear();
    }
    /**
     * 检查整组帧是否已加载并与原图尺寸一致
     * @param {PreviewTypes.Frame} origin 精灵当前绑定的帧
     * @param {(PreviewTypes.Frame | undefined)[]} frames 同一动作的加载结果
     * @returns {frames is PreviewTypes.Frame[]} 所有帧是否具有相同的有效尺寸
     */
    static matchesSize(origin, frames) {
        const size = origin.originalSize;
        if (!Number.isFinite(size?.width)
            || !Number.isFinite(size?.height)
            || size.width <= 0
            || size.height <= 0) {
            return false;
        }
        return frames.every((frame) => frame?.originalSize?.width === size.width && frame.originalSize.height === size.height);
    }
    /**
     * 提取图集路径或图片所在目录
     * @param {string} url 资源路径
     * @returns {string} 同一序列共享的来源标识
     */
    static sourceKey(url) {
        return PreviewDefine_1.PreviewDefine.ATLAS.test(url) ? url : url.slice(0, url.lastIndexOf("/") + 1);
    }
    /**
     * 复用同一来源的在途查询并在失败后允许重试
     * @param {Map<string, Promise<T>>} map 在途请求索引
     * @param {string} key 查询标识
     * @param {() => Promise<T>} factory 首次查询的发起函数
     * @returns {Promise<T>} 返回首次查询结果或传播对应错误
     */
    static memo(map, key, factory) {
        const cached = map.get(key);
        if (cached) {
            return cached;
        }
        const request = factory().catch((error) => {
            if (map.get(key) === request) {
                map.delete(key);
            }
            throw error;
        });
        map.set(key, request);
        return request;
    }
    /**
     * 在场景并发限额内调度异步工作
     * @param {() => Promise<T>} work 等待调度的异步任务
     * @returns {Promise<T>} 工作结束后完成或以原错误拒绝
     */
    async run(work) {
        if (this._running >= PreviewDefine_1.PreviewDefine.MAX_TASKS) {
            await new Promise((resolve) => {
                this._waiting.push(resolve);
            });
        }
        else {
            this._running++;
        }
        try {
            return await work();
        }
        finally {
            const next = this._waiting[this._cursor];
            if (next) {
                this._waiting[this._cursor] = undefined;
                this._cursor++;
                if (this._cursor === this._waiting.length) {
                    this._waiting.length = 0;
                    this._cursor = 0;
                }
                else if (this._cursor >= PreviewDefine_1.PreviewDefine.COMPACT_AFTER && this._cursor * 2 >= this._waiting.length) {
                    this._waiting.splice(0, this._cursor);
                    this._cursor = 0;
                }
                next();
            }
            else {
                this._running--;
            }
        }
    }
    /**
     * 向资源数据库发出受并发限制的请求
     * @param {PreviewDefine.Query} method 数据库方法
     * @param {unknown} value 请求参数
     * @returns {Promise<unknown>} 返回查询结果或在请求失败时拒绝
     */
    query(method, value) {
        return this.run(async () => {
            if (this._closed) {
                return null;
            }
            return this._host.Editor?.Message.request(PreviewDefine_1.PreviewDefine.DATABASE, method, value);
        });
    }
    /**
     * 从资源信息中提取有效的精灵帧身份
     * @param {unknown} info 资源元数据
     * @param {Entry[]} entries 收集有效帧的列表
     * @param {string} name 独立图片名称
     */
    static collect(info, entries, name) {
        if (!info
            || typeof info !== "object"
            || !("subAssets" in info)
            || !info.subAssets
            || typeof info.subAssets !== "object") {
            return;
        }
        const items = Object.values(info.subAssets);
        for (const item of items) {
            if (!item
                || typeof item !== "object"
                || !("importer" in item)
                || item.importer !== PreviewDefine_1.PreviewDefine.FRAME_IMPORTER
                || !("uuid" in item)
                || typeof item.uuid !== "string"
                || !item.uuid) {
                continue;
            }
            const label = name ?? ("name" in item ? item.name : undefined);
            if (typeof label === "string") {
                entries.push({
                    name: label,
                    uuid: item.uuid,
                });
            }
            if (name) {
                return;
            }
        }
    }
    /**
     * 按图集或目录扫描可用序列
     * @param {string} url 资源路径
     * @param {boolean} atlas 是否按图集处理
     * @returns {Promise<Index>} 扫描完成后返回索引或在查询失败时拒绝
     */
    async lookup(url, atlas) {
        const entries = [];
        if (atlas) {
            Frames.collect(await this.query(PreviewDefine_1.PreviewDefine.Query.INFO, url), entries);
        }
        else {
            if (/[*?[\]{}!()]/.test(url)) {
                return new Map();
            }
            const files = await this.query(PreviewDefine_1.PreviewDefine.Query.FILES, {
                pattern: url + "*.png",
            });
            if (!Array.isArray(files)) {
                return new Map();
            }
            const list = files;
            for (const file of list) {
                if (file
                    && typeof file === "object"
                    && "name" in file
                    && typeof file.name === "string"
                    && "url" in file
                    && file.url === url + file.name) {
                    Frames.collect(file, entries, file.name);
                }
            }
        }
        return Frames.groupFrames(entries, url);
    }
    /**
     * 按起始帧匹配连续序列
     * @param {PreviewTypes.Frame} frame 原始精灵帧
     * @param {PreviewTypes.Subscription} cancel 当前订阅的取消句柄
     * @returns {Promise<string[] | undefined>} 返回同组标识或无匹配结果，查询失败时拒绝
     */
    async find(frame, cancel) {
        const url = await Frames.memo(this._urls, cancel.base, async () => {
            const result = await this.query(PreviewDefine_1.PreviewDefine.Query.URL, cancel.base);
            return typeof result === "string" ? result : "";
        });
        if (this._closed
            || cancel.stopped
            || !url.startsWith(PreviewDefine_1.PreviewDefine.ROOT)) {
            return;
        }
        const atlas = PreviewDefine_1.PreviewDefine.ATLAS.test(url);
        if (!atlas && !PreviewDefine_1.PreviewDefine.PNG.test(url)) {
            return;
        }
        if (!PreviewDefine_1.PreviewDefine.DIRECTORY.test(url) && !Frames.parseName(frame.name)?.animated) {
            return;
        }
        const key = Frames.sourceKey(url);
        cancel.key = key;
        const index = await Frames.memo(this._sources, key, () => this.lookup(key, atlas));
        return index.get(frame.uuid);
    }
    /**
     * 增加序列引用并在首次使用时加载帧
     * @param {string[]} ids 同组帧的有序标识
     * @returns {Group} 共享的加载进度及持有记录
     */
    acquire(ids) {
        const cached = this._loaded.get(ids);
        if (cached) {
            cached.users++;
            return cached;
        }
        const group = { ids: ids, users: 1, owned: [], ready: Promise.resolve([]) };
        this._loaded.set(ids, group);
        group.ready = Promise.all(ids.map((id) => this.load(group, id)));
        return group;
    }
    /**
     * 最后一个订阅退出时归还整组引用
     * @param {Group} group 共享加载记录
     */
    drop(group) {
        if (this._closed) {
            return;
        }
        group.users--;
        if (group.users) {
            return;
        }
        this._loaded.delete(group.ids);
        this.releaseFrames(group);
    }
    /**
     * 归还已持有的精灵帧，保留引擎原有缓存
     * @param {Group} group 无需继续播放的序列
     */
    releaseFrames(group) {
        for (const item of group.owned) {
            item.frame.decRef(!item.cached);
        }
        group.owned.length = 0;
    }
    /**
     * 申请单帧并在取消时归还晚到的资源
     * @param {Group} group 共享加载记录
     * @param {string} uuid 主资源或帧标识
     * @returns {Promise<PreviewTypes.Frame | undefined>} 加载完成后返回有效帧或在引擎报错时拒绝
     */
    load(group, uuid) {
        return this.run(() => this.loadFrame(group, uuid));
    }
    /**
     * 取得并发名额后加载单帧，释放取消期间到达的结果
     * @param {Group} group 共享加载记录
     * @param {string} uuid 精灵帧标识
     * @returns {Promise<PreviewTypes.Frame | undefined>} 完成时返回有效帧，取消时返回空值，引擎报错时拒绝
     */
    async loadFrame(group, uuid) {
        const cc = this._cc;
        if (this._closed
            || !group.users
            || !cc.SpriteFrame) {
            return;
        }
        const cached = cc.assetManager.assets.has(uuid);
        const frame = await new Promise((resolve, reject) => {
            cc.assetManager.loadAny({
                uuid: uuid,
            }, (error, value) => {
                if (error) {
                    reject(error);
                    return;
                }
                resolve(value);
            });
        });
        if (!(frame instanceof cc.SpriteFrame)) {
            return;
        }
        frame.addRef();
        if (this._closed || !group.users) {
            frame.decRef(!cached);
            return;
        }
        group.owned.push({
            frame: frame,
            cached: cached,
        });
        return frame;
    }
}
exports.default = Frames;
