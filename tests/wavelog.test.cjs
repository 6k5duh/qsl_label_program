"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
require("../adif.js");
require("../wavelog-api.js");

const api = globalThis.QslWavelogApi;
const token = "test-token";
const selection = {stationId:2,start:"2026-12-05",end:"2026-12-07"};
function record(day, call) {
  return "<QSO_DATE:8>202612" + day + "<CALL:" + call.length + ">" + call + "<EOR>";
}
function fetchMock(t, respond) {
  return t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url.origin, "https://wavelog.ymsh.synology.me");
    assert.equal(opts.method, "GET");
    assert.equal(opts.headers.Authorization, "Bearer test-token");
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.redirect, "error");
    assert.ok(!url.href.includes(token));
    return respond(url);
  });
}

test("lists stations from the fixed Wavelog v2 resource", async t => {
  fetchMock(t, url => {
    assert.equal(url.pathname, "/index.php/api/v2/station");
    return Response.json({data:[{id:2, name:"Home", callsign:"HL0QSL"}]});
  });
  assert.deepEqual(await api.stations(token), [{id:2,name:"HL0QSL · Home"}]);
});

test("requests the selected UTC interval and joins ADIF pages in QSO order", async t => {
  const mock = fetchMock(t, url => {
    assert.equal(url.pathname, "/index.php/api/v2/qso");
    const params = url.searchParams;
    for (const [k,v] of Object.entries({station_id:"2",qso_since:selection.start,qso_until:selection.end,format:"adif"})) {
      assert.equal(params.get(k),v);
    }
    if (params.get("since_id") === "0") {
      return Response.json({data:{exported:2,lastfetchedid:10,adif:record("07","JA1XYZ")+record("04","W1OLD")},meta:{total:3,has_more:true}});
    }
    assert.equal(params.get("since_id"),"10");
    return Response.json({data:{exported:1,lastfetchedid:18,adif:record("05","W1QSL")},meta:{total:1,has_more:false}});
  });
  const {records, warnings} = await api.contacts(token,selection);
  assert.deepEqual(records.map(r => r.call),["W1QSL","JA1XYZ"]);
  assert.deepEqual(warnings,[]);
  assert.equal(mock.mock.callCount(),2);
});

test("empty responses and query limits", async t => {
  const mock = fetchMock(t, () => Response.json({data:{exported:0,adif:null},meta:{total:0}}));
  assert.deepEqual(await api.contacts(token,selection),{records:[],warnings:[]});
  mock.mock.mockImplementation(() => Response.json({data:{exported:1,lastfetchedid:1,adif:record("07","JA1XYZ")},meta:{total:5001}}));
  await assert.rejects(api.contacts(token,selection),/5,000/);
});

test("rejects incomplete exports and repeated cursors before returning records", async t => {
  fetchMock(t, () => Response.json({data:{exported:1,lastfetchedid:10,adif:record("07","JA1XYZ")},meta:{has_more:true}}));
  await assert.rejects(api.contacts(token,selection),/위치/);
});

test("reports authentication and permission errors", async t => {
  const mock = fetchMock(t, () => new Response("", {status:401}));
  await assert.rejects(api.stations(token),/토큰/);
  mock.mock.mockImplementation(() => new Response("", {status:403}));
  await assert.rejects(api.stations(token),/qso:read/);
});
