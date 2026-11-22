import { describe, expect, it } from 'vitest';
import { projectSafeErrorLocation, projectSafeStackLocation } from '../src/modules/feedback/errorLocation';

describe('客户端错误位置安全投影', () => {
    it('只提取正式站点构建产物指纹和行列，并可在读取投影时保留', () => {
        const location = projectSafeErrorLocation('https://easyboardgame.top/assets/index-AbCd1234.js:12:345', undefined);
        expect(location).toEqual({ bundle: 'AbCd1234', line: 12, column: 345 });
        expect(projectSafeErrorLocation(undefined, location)).toEqual(location);
        expect(projectSafeErrorLocation('http://8.148.71.102/assets/index-AbCd1234.js:12:345', undefined)).toEqual(location);
    });

    it('拒绝外站、页面、查询参数、原始堆栈和不合法的持久化位置', () => {
        for (const source of [
            'https://other.example/assets/index-AbCd1234.js:12:345',
            'http://8.148.71.102.evil.example/assets/index-AbCd1234.js:12:345',
            'http://8.148.71.102/assets/index-AbCd1234.js?token=private:12:345',
            'https://easyboardgame.top/play/private-player:12:345',
            'https://easyboardgame.top/assets/index-AbCd1234.js?token=private:12:345',
            'at function (https://easyboardgame.top/assets/index-AbCd1234.js:12:345)',
        ]) expect(projectSafeErrorLocation(source, undefined)).toBeUndefined();
        expect(projectSafeErrorLocation(undefined, { bundle: '../private', line: 1, column: 2 })).toBeUndefined();
    });

    it('从 React 异常堆栈中提取公开构建位置，忽略私有和外站地址', () => {
        const stack = 'TypeError: private message\nrender@https://easyboardgame.top/assets/index-AbCd1234.js:12:345\nother@https://other.example/private:1:2';
        expect(projectSafeStackLocation(stack)).toEqual({ bundle: 'AbCd1234', line: 12, column: 345 });
        expect(projectSafeStackLocation('at https://other.example/assets/index-AbCd1234.js:12:345')).toBeUndefined();
        expect(projectSafeStackLocation('at https://easyboardgame.top/assets/index-AbCd1234.js?token=private:12:345')).toBeUndefined();
        expect(projectSafeStackLocation('render@http://localhost/assets/index-AbCd1234.js:12:345')).toEqual({ bundle: 'AbCd1234', line: 12, column: 345 });
    });
});
