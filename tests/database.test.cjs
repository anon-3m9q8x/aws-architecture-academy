const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require('@electric-sql/pglite');

test('Postgres RLS isolates accounts and RPC rejects stale writes', async () => {
  const db = new PGlite();
  const alice = '00000000-0000-4000-8000-000000000001';
  const bob = '00000000-0000-4000-8000-000000000002';
  let currentId;
  const payload = {format:'aws-academy-v1',records:{'aaa.notebook.v1':{notes:{ec2:'test memo'},completed:['ec2'],favorites:[]}}};
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      insert into auth.users values ('${alice}'), ('${bob}');
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema public, auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
    `);
    const schema = readFileSync(new URL('../supabase/schema.sql', `file://${__filename}`), 'utf8');
    await db.exec("create table public.nutripath_accounts (user_id uuid, data jsonb); insert into public.nutripath_accounts values ('"+alice+"', '{\"keep\":true}')");
    await db.exec(schema);
    await db.exec(schema); // Installation is repeatable.
    async function as(id, role='authenticated') {
      currentId=id;
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
      await db.exec(`set role ${role}`);
    }
    async function save(revision, data=payload) {
      return db.query('select * from public.save_academy_state($1::jsonb, $2::bigint, $3::uuid)', [JSON.stringify(data), revision, currentId || null]);
    }
    await as(alice);
    assert.equal((await save(0)).rows[0].revision, 1);
    assert.equal((await save(1)).rows[0].revision, 2);
    await assert.rejects(save(1), {code:'PT409'});
    await assert.rejects(save(0), {code:'PT409'});
    assert.equal((await db.query('select * from public.academy_accounts')).rows.length, 1);

    await as(bob);
    await assert.rejects(db.query('select * from public.save_academy_state($1::jsonb,0,$2::uuid)',[JSON.stringify(payload),alice]), {code:'42501'});
    assert.equal((await db.query('select * from public.academy_accounts')).rows.length, 0);
    assert.equal((await db.query('update public.academy_accounts set data=$1 where user_id=$2 returning *', [JSON.stringify(payload), alice])).rows.length, 0);
    await assert.rejects(db.query('insert into public.academy_accounts(user_id,data) values($1,$2)', [alice,JSON.stringify(payload)]), {code:'42501'});
    await assert.rejects(save(0,{}), {code:'23514'});
    await assert.rejects(save(0,{format:null,records:{}}), {code:'23514'});
    assert.equal((await save(0)).rows[0].user_id, bob);

    await as('', 'anon');
    await assert.rejects(db.query('select * from public.academy_accounts'), {code:'42501'});
    await assert.rejects(save(0), {code:'42501'});
    await as(alice);
    assert.deepEqual((await db.query('select user_id, revision from public.academy_accounts')).rows, [{user_id:alice, revision:2}]);
    await db.exec('reset role');
    assert.deepEqual((await db.query('select data from public.nutripath_accounts')).rows,[{data:{keep:true}}]);
  } finally { await db.close(); }
});

test('アカウント名は 1 人だけが使え、表記ゆれも同じ名前として扱う', async () => {
  const db = new PGlite();
  const alice = '00000000-0000-4000-8000-000000000001', bob = '00000000-0000-4000-8000-000000000002', carol = '00000000-0000-4000-8000-000000000003';
  const named = (name) => JSON.stringify({format:'aws-academy-v1',records:{'aaa.profile.v1':{name}}});
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create table auth.users (id uuid primary key);
      insert into auth.users values ('${alice}'), ('${bob}'), ('${carol}');
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema public, auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
    `);
    const schema = readFileSync(new URL('../supabase/schema.sql', `file://${__filename}`), 'utf8');
    await db.exec(schema);
    // 既存データ: carol と bob が同じ名前を設定済み(先に更新した carol のものになる)
    await db.query("insert into public.academy_accounts(user_id,data,updated_at) values ($1,$2,now() - interval '1 day'), ($3,$4,now())", [carol, named('Hanako'), bob, named('hanako')]);
    await db.exec(schema); // 再実行で既存の名前を取り込む
    async function as(id, role='authenticated') {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
      await db.exec(`set role ${role}`);
    }
    const claim = (n) => db.query('select public.claim_academy_name($1) as name', [n]);
    const free = async (n) => (await db.query('select public.academy_name_available($1) as ok', [n])).rows[0].ok;

    await as(alice);
    assert.equal((await claim('  Taro   Yamada ')).rows[0].name, 'Taro Yamada');
    assert.equal(await free('taro yamada'), true); // 自分の名前は使える
    await assert.rejects(claim('Hanako'), {code:'23505'}); // 取り込み済みの名前
    await assert.rejects(db.query('select * from public.academy_names'), {code:'42501'}); // 一覧は読めない

    await as(bob);
    assert.equal(await free('Taro Yamada'), false);
    await assert.rejects(claim('ｔａｒｏ　ｙａｍａｄａ'), {code:'23505'}); // 全角・大文字小文字・空白の違いは同じ名前
    await assert.rejects(claim('TaroYamada'), {code:'23505'});
    await assert.rejects(claim('x'.repeat(31)), {code:'22023'});
    assert.equal((await claim('Jiro')).rows[0].name, 'Jiro');
    assert.equal((await claim('Saburo')).rows[0].name, 'Saburo'); // 変更すると前の名前は空く

    await as(alice);
    assert.equal(await free('Jiro'), true);
    assert.equal((await claim('')).rows[0].name, ''); // 解除
    await as(bob);
    assert.equal((await claim('Taro Yamada')).rows[0].name, 'Taro Yamada');

    await as('', 'anon');
    assert.equal(await free('Hanako'), false); // 未ログインでも空きは確認できる
    assert.equal(await free('だれも使っていない名前'), true);
    await assert.rejects(claim('Guest'), {code:'42501'}); // 登録はできない
  } finally { await db.close(); }
});
