import { describe, expect, it } from 'vitest';
import * as social from './social-local';
import { BackendError, type DiaryEntryInput } from './types';

/**
 * Le regole degli account personali, uguali a quelle del server (tabella «Che cosa succede quando…»).
 * Quattro persone di fantasia sullo stesso archivio: A gestisce il ricettario (qui non conta nulla), B, C, D.
 */
const U = { A: 'u-a', B: 'u-b', C: 'u-c', D: 'u-d' };
function world() {
  const s = social.emptySocial();
  for (const [k, id] of Object.entries(U)) social.ensureUser(s, { id, email: `${k.toLowerCase()}@example.com`, name: `Persona ${k}` }, { username: `persona.${k.toLowerCase()}` });
  return s;
}
const entry = (over: Partial<DiaryEntryInput> = {}): DiaryEntryInput => ({ number: 1, recipeId: null, customTitle: 'Pasta di prova', cookedOn: null, datePrecision: 'unknown', participants: [], servings: null, notes: null, changes: null, wouldRedo: null, ...over });
const friends = (s: social.SocialStore, a: string, b: string) => {
  social.requestFriend(s, a, social.profileOf(s, b)!.username!);
  social.answerFriend(s, b, social.profileOf(s, a)!.username!, true);
};
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof BackendError ? e.code : 'altro';
  }
  return null;
};
const titles = (s: social.SocialStore, uid: string) => social.listDiary(s, uid).map((e) => e.customTitle);

describe('profilo e username', () => {
  it('lo username è unico, normalizzato, e quelli riservati non si prendono', () => {
    const s = world();
    expect(social.updateProfile(s, U.A, { username: '@Nuovo.Nome ' }).username).toBe('nuovo.nome');
    expect(code(() => social.updateProfile(s, U.B, { username: 'nuovo.nome' }))).toBe('conflict');
    expect(code(() => social.updateProfile(s, U.B, { username: 'admin' }))).toBe('invalid');
    expect(code(() => social.updateProfile(s, U.B, { username: 'a' }))).toBe('invalid');
    expect(code(() => social.updateProfile(s, U.B, { username: 'con spazi' }))).toBe('invalid');
    // Riconfermare il proprio username non è un conflitto.
    expect(social.updateProfile(s, U.A, { username: 'nuovo.nome', displayName: '  Ada  ' }).displayName).toBe('Ada');
  });
  it('«seppia» è solo di chi ha riscattato il regalo', () => {
    const s = world();
    expect(code(() => social.updateProfile(s, U.C, { username: 'seppia' }))).not.toBeNull();
    expect(social.updateProfile(s, U.B, { username: 'seppia' }, { gift: true }).username).toBe('seppia');
  });
  it('propone uno username libero anche se la base è occupata o riservata', () => {
    const s = world();
    expect(social.freeUsername(s, 'persona.a')).toBe('persona.a1');
    expect(social.freeUsername(s, 'owner')).not.toBe('owner');
    expect(social.freeUsername(s, 'io')).toMatch(/^[a-z0-9._]{3,20}$/);
  });
  it('agli altri non escono mai email né identificativi', () => {
    const s = world();
    friends(s, U.A, U.B);
    const dump = JSON.stringify([social.findPerson(s, U.A, 'persona.b'), social.friendsOverview(s, U.A), social.listNotifications(s, U.B)]);
    expect(dump).not.toMatch(/example\.com|u-b|u-a/);
  });
});

describe('amicizie e blocchi', () => {
  it('richiesta → accettazione; due richieste incrociate fanno subito amicizia', () => {
    const s = world();
    expect(social.requestFriend(s, U.A, 'persona.b')).toBe('sent');
    expect(social.findPerson(s, U.B, 'persona.a')?.relation).toBe('received');
    expect(social.unreadCount(s, U.B)).toBe(1);
    social.answerFriend(s, U.B, 'persona.a', true);
    expect(social.friendsOverview(s, U.A).friends.map((p) => p.username)).toEqual(['persona.b']);
    expect(social.listNotifications(s, U.A).map((n) => n.kind)).toEqual(['friend_accepted']);

    social.requestFriend(s, U.C, 'persona.d');
    expect(social.requestFriend(s, U.D, 'persona.c')).toBe('friends');
  });
  it('rifiuto e annullamento tolgono la richiesta, e si può richiedere di nuovo', () => {
    const s = world();
    social.requestFriend(s, U.A, 'persona.b');
    social.answerFriend(s, U.B, 'persona.a', false);
    expect(social.friendsOverview(s, U.A).sent).toEqual([]);
    expect(social.unreadCount(s, U.B)).toBe(0);
    social.requestFriend(s, U.A, 'persona.b');
    social.cancelFriendRequest(s, U.A, 'persona.b');
    expect(social.friendsOverview(s, U.B).received).toEqual([]);
    expect(code(() => social.answerFriend(s, U.B, 'persona.a', true))).toBe('invalid');
  });
  it('non ci si chiede l’amicizia da soli, e chi non esiste non si trova', () => {
    const s = world();
    expect(code(() => social.requestFriend(s, U.A, 'persona.a'))).toBe('invalid');
    expect(social.findPerson(s, U.A, 'nessuno')).toBeNull();
    expect(social.findPerson(s, U.A, 'persona.a')?.relation).toBe('self');
    expect(code(() => social.requestFriend(s, U.A, 'nessuno'))).not.toBeNull();
  });
  it('chi blocca sparisce per l’altro; il blocco toglie amicizia, richieste e ricordi condivisi nei due sensi', () => {
    const s = world();
    friends(s, U.A, U.B);
    const mine = social.saveDiaryEntry(s, U.A, entry({ customTitle: 'Di A' }));
    const theirs = social.saveDiaryEntry(s, U.B, entry({ customTitle: 'Di B' }));
    social.setMemoryPeople(s, U.A, mine.id, ['persona.b']);
    social.answerMemoryInvite(s, U.B, mine.id, true);
    social.setMemoryPeople(s, U.B, theirs.id, ['persona.a']);
    social.answerMemoryInvite(s, U.A, theirs.id, true);
    const photo = social.addPhoto(s, U.B, mine.id, { id: 'p1', ext: 'webp', width: 10, height: 10, bytes: 100 });
    social.setRatings(s, U.B, mine.id, [{ participant: 'Persona B', score: 9, mine: true }]);

    const gone = social.blockPerson(s, U.A, 'persona.b');
    expect(gone).toContain(photo.path);
    expect(titles(s, U.A)).toEqual(['Di A']);
    expect(titles(s, U.B)).toEqual(['Di B']);
    expect(social.listDiary(s, U.A)[0]!.ratings).toEqual([]);
    expect(social.friendsOverview(s, U.A).friends).toEqual([]);
    expect(social.friendsOverview(s, U.A).blocked.map((p) => p.username)).toEqual(['persona.b']);
    // Chi è bloccato non trova più l'altra persona e non può scriverle.
    expect(social.findPerson(s, U.B, 'persona.a')).toBeNull();
    expect(code(() => social.requestFriend(s, U.B, 'persona.a'))).not.toBeNull();
    expect(code(() => social.requestFriend(s, U.A, 'persona.b'))).toBe('forbidden');
    // Sbloccare non ricrea niente.
    social.unblockPerson(s, U.A, 'persona.b');
    expect(social.findPerson(s, U.B, 'persona.a')?.relation).toBe('none');
    expect(titles(s, U.B)).toEqual(['Di B']);
  });
});

describe('diario personale', () => {
  it('ogni ricordo nasce privato: lo vede solo chi l’ha scritto, qualunque cosa siano gli altri', () => {
    const s = world();
    friends(s, U.A, U.C);
    const e = social.saveDiaryEntry(s, U.C, entry({ customTitle: 'Segreta' }));
    for (const other of [U.A, U.B, U.D]) {
      expect(social.listDiary(s, other)).toEqual([]);
      expect(code(() => social.setRatings(s, other, e.id, []))).not.toBeNull();
      expect(code(() => social.saveDiaryEntry(s, other, { ...entry(), id: e.id }))).not.toBeNull();
      expect(code(() => social.deleteDiaryEntry(s, other, e.id))).not.toBeNull();
      expect(code(() => social.addPhoto(s, other, e.id, { id: 'x', ext: 'jpg', width: 1, height: 1, bytes: 1 }))).not.toBeNull();
      expect(JSON.stringify(social.exportMyData(s, other))).not.toContain('Segreta');
    }
    expect(social.listDiary(s, U.C)[0]).toMatchObject({ mine: true, number: 1, people: [], owner: { username: 'persona.c' } });
  });
  it('la numerazione è per persona, e in quanti eravamo sta tra 1 e 24', () => {
    const s = world();
    social.saveDiaryEntry(s, U.A, entry());
    expect(social.nextDiaryNumber(s, U.A)).toBe(2);
    expect(social.nextDiaryNumber(s, U.B)).toBe(1);
    expect(social.saveDiaryEntry(s, U.B, entry({ servings: 4 })).servings).toBe(4);
    expect(code(() => social.saveDiaryEntry(s, U.A, entry()))).toBe('invalid');
    expect(code(() => social.saveDiaryEntry(s, U.A, entry({ number: 2, servings: 25 })))).toBe('invalid');
  });
  it('il diario è in ordine di data, poi di scrittura, dal più recente', () => {
    const s = world();
    social.saveDiaryEntry(s, U.A, entry({ number: 1, customTitle: 'vecchia', cookedOn: '2024-01-10', datePrecision: 'day' }));
    social.saveDiaryEntry(s, U.A, entry({ number: 2, customTitle: 'nuova', cookedOn: '2025-06-01', datePrecision: 'day' }));
    expect(titles(s, U.A)).toEqual(['nuova', 'vecchia']);
  });
});

describe('ricordi condivisi', () => {
  function shared() {
    const s = world();
    friends(s, U.A, U.B);
    friends(s, U.A, U.C);
    const e = social.saveDiaryEntry(s, U.A, entry({ customTitle: 'Insieme' }));
    return { s, id: e.id };
  }
  it('si invitano solo gli amici; l’invito mostra il minimo e non apre il ricordo', () => {
    const { s, id } = shared();
    expect(code(() => social.setMemoryPeople(s, U.A, id, ['persona.d']))).not.toBeNull();
    expect(code(() => social.setMemoryPeople(s, U.B, id, ['persona.c']))).not.toBeNull();
    social.setMemoryPeople(s, U.A, id, ['persona.b']);
    expect(social.listDiary(s, U.B)).toEqual([]);
    const [inv] = social.listMemoryInvites(s, U.B);
    expect(inv).toMatchObject({ entryId: id, customTitle: 'Insieme', from: { username: 'persona.a' } });
    expect(Object.keys(inv!)).not.toEqual(expect.arrayContaining(['notes', 'photos', 'ratings']));
    expect(social.listNotifications(s, U.B)[0]).toMatchObject({ kind: 'memory_invite', read: false });
    // C è amico di A ma non è invitato: niente.
    expect(social.listMemoryInvites(s, U.C)).toEqual([]);
    expect(social.listDiary(s, U.C)).toEqual([]);
  });
  it('chi accetta legge tutto, aggiunge foto e il proprio voto, ma non modifica né invita', () => {
    const { s, id } = shared();
    social.setMemoryPeople(s, U.A, id, ['persona.b', 'persona.c']);
    social.answerMemoryInvite(s, U.B, id, true);
    const seen = social.listDiary(s, U.B)[0]!;
    expect(seen).toMatchObject({ mine: false, owner: { username: 'persona.a' } });
    // Chi partecipa vede solo chi ha accettato; chi ha scritto vede tutti gli stati.
    expect(seen.people.map((p) => [p.username, p.status])).toEqual([['persona.b', 'accepted']]);
    expect(social.listDiary(s, U.A)[0]!.people.map((p) => p.status).sort()).toEqual(['accepted', 'invited']);
    expect(social.listNotifications(s, U.A).map((n) => n.kind)).toContain('memory_accepted');

    social.setRatings(s, U.A, id, [{ participant: 'Persona A', score: 7, mine: true }]);
    // B manda l'elenco intero provando a cambiare anche il voto di A: cambia solo il suo.
    social.setRatings(s, U.B, id, [
      { participant: 'Persona A', score: 1, mine: false },
      { participant: 'Persona B', score: 9, mine: true },
    ]);
    const ratings = social.listDiary(s, U.A)[0]!.ratings;
    expect(ratings.map((r) => [r.participant, r.score, r.mine])).toEqual([
      ['Persona A', 7, true],
      ['Persona B', 9, false],
    ]);
    const photo = social.addPhoto(s, U.B, id, { id: 'p1', ext: 'webp', width: 10, height: 10, bytes: 100 });
    expect(photo).toMatchObject({ mine: true, by: 'persona.b' });
    expect(social.canSeePhoto(s, U.A, photo.path)).toBe(true);
    expect(social.canSeePhoto(s, U.C, photo.path)).toBe(false); // invitato ma non ha accettato
    expect(social.canSeePhoto(s, U.D, photo.path)).toBe(false);
    expect(social.listNotifications(s, U.A).map((n) => n.kind)).toContain('memory_photo');
    expect(code(() => social.saveDiaryEntry(s, U.B, { ...entry({ customTitle: 'Mia' }), id }))).not.toBeNull();
    expect(code(() => social.setMemoryPeople(s, U.B, id, ['persona.b']))).not.toBeNull();
    expect(code(() => social.deleteDiaryEntry(s, U.B, id))).not.toBeNull();
  });
  it('una foto la elimina chi l’ha caricata o chi ha scritto il ricordo, non gli altri', () => {
    const { s, id } = shared();
    social.setMemoryPeople(s, U.A, id, ['persona.b', 'persona.c']);
    social.answerMemoryInvite(s, U.B, id, true);
    social.answerMemoryInvite(s, U.C, id, true);
    const ofB = social.addPhoto(s, U.B, id, { id: 'pb', ext: 'webp', width: 1, height: 1, bytes: 1 });
    const ofA = social.addPhoto(s, U.A, id, { id: 'pa', ext: 'webp', width: 1, height: 1, bytes: 1 });
    expect(code(() => social.deletePhoto(s, U.C, ofB.id))).not.toBeNull();
    expect(code(() => social.deletePhoto(s, U.B, ofA.id))).not.toBeNull();
    expect(social.deletePhoto(s, U.A, ofB.id)).toEqual([ofB.path]);
    expect(social.listDiary(s, U.C)[0]!.photos.map((p) => p.id)).toEqual([ofA.id]);
  });
  it('rifiuto: niente accesso; chi ha scritto lo vede e può invitare di nuovo', () => {
    const { s, id } = shared();
    social.setMemoryPeople(s, U.A, id, ['persona.b']);
    social.answerMemoryInvite(s, U.B, id, false);
    expect(social.listDiary(s, U.B)).toEqual([]);
    expect(social.listMemoryInvites(s, U.B)).toEqual([]);
    expect(social.listDiary(s, U.A)[0]!.people[0]).toMatchObject({ username: 'persona.b', status: 'declined' });
    social.setMemoryPeople(s, U.A, id, ['persona.b']);
    expect(social.listMemoryInvites(s, U.B)).toHaveLength(1);
  });
  it('uscita e revoca: il ricordo sparisce per quella persona, con le sue foto e il suo voto', () => {
    const { s, id } = shared();
    social.setMemoryPeople(s, U.A, id, ['persona.b', 'persona.c']);
    social.answerMemoryInvite(s, U.B, id, true);
    social.answerMemoryInvite(s, U.C, id, true);
    const pb = social.addPhoto(s, U.B, id, { id: 'pb', ext: 'webp', width: 1, height: 1, bytes: 1 });
    const pc = social.addPhoto(s, U.C, id, { id: 'pc', ext: 'webp', width: 1, height: 1, bytes: 1 });
    social.setRatings(s, U.B, id, [{ participant: 'Persona B', score: 8, mine: true }]);
    social.setRatings(s, U.C, id, [{ participant: 'Persona C', score: 6, mine: true }]);

    expect(social.leaveMemory(s, U.B, id)).toEqual([pb.path]);
    expect(social.listDiary(s, U.B)).toEqual([]);
    expect(social.setMemoryPeople(s, U.A, id, []).removed).toEqual([pc.path]);
    expect(social.listDiary(s, U.C)).toEqual([]);
    const left = social.listDiary(s, U.A)[0]!;
    expect(left.photos).toEqual([]);
    expect(left.ratings).toEqual([]);
    expect(left.people).toEqual([]);
  });
  it('togliere l’amicizia annulla gli inviti in attesa, ma i ricordi già condivisi restano', () => {
    const { s, id } = shared();
    social.setMemoryPeople(s, U.A, id, ['persona.b', 'persona.c']);
    social.answerMemoryInvite(s, U.B, id, true);
    social.removeFriend(s, U.A, 'persona.b');
    social.removeFriend(s, U.C, 'persona.a');
    expect(titles(s, U.B)).toEqual(['Insieme']);
    expect(social.listMemoryInvites(s, U.C)).toEqual([]);
    // Chi non è più amico resta nell'elenco finché partecipa, ma non si può invitare da capo.
    social.leaveMemory(s, U.B, id);
    expect(code(() => social.setMemoryPeople(s, U.A, id, ['persona.b']))).not.toBeNull();
  });
  it('eliminare il ricordo lo toglie a tutti e restituisce tutte le foto da cancellare', () => {
    const { s, id } = shared();
    social.setMemoryPeople(s, U.A, id, ['persona.b']);
    social.answerMemoryInvite(s, U.B, id, true);
    const pb = social.addPhoto(s, U.B, id, { id: 'pb', ext: 'webp', width: 1, height: 1, bytes: 1 });
    expect(social.deleteDiaryEntry(s, U.A, id)).toEqual([pb.path]);
    expect(social.listDiary(s, U.B)).toEqual([]);
    expect(social.listNotifications(s, U.B).every((n) => n.entryId === null)).toBe(true);
  });
});

describe('dati personali', () => {
  it('raccolte, lista della spesa e «in casa» sono per account', () => {
    const s = world();
    social.setCollection(s, U.A, 'r1', 'favorite', true);
    social.putState(s, U.A, 'shopping', { sources: [{ recipeId: 'r1', servings: 2 }] });
    expect(social.listCollections(s, U.A)).toHaveLength(1);
    expect(social.listCollections(s, U.B)).toEqual([]);
    expect(social.getState(s, U.B, 'shopping')).toBeNull();
    expect(social.getState(s, U.A, 'shopping')?.value).toEqual({ sources: [{ recipeId: 'r1', servings: 2 }] });
    expect(code(() => social.putState(s, U.A, 'altro' as never, 1))).not.toBeNull();
    expect(code(() => social.listCollections(s, null))).toBe('auth');
  });
  it('l’esportazione contiene solo cose mie', () => {
    const s = world();
    friends(s, U.A, U.B);
    social.saveDiaryEntry(s, U.A, entry({ customTitle: 'Di A' }));
    social.saveDiaryEntry(s, U.B, entry({ customTitle: 'Di B, privata' }));
    const out = JSON.stringify(social.exportMyData(s, U.A));
    expect(out).toContain('Di A');
    expect(out).toContain('persona.b'); // l'amicizia è un dato mio
    expect(out).not.toContain('Di B, privata');
    expect(out).not.toContain('b@example.com');
  });
  it('eliminare l’account toglie diario, amicizie, ricordi condivisi scritti da me, e le mie foto e i miei voti altrove', () => {
    const s = world();
    friends(s, U.A, U.B);
    const mine = social.saveDiaryEntry(s, U.A, entry({ customTitle: 'Di A' }));
    const theirs = social.saveDiaryEntry(s, U.B, entry({ customTitle: 'Di B' }));
    social.setMemoryPeople(s, U.A, mine.id, ['persona.b']);
    social.answerMemoryInvite(s, U.B, mine.id, true);
    social.setMemoryPeople(s, U.B, theirs.id, ['persona.a']);
    social.answerMemoryInvite(s, U.A, theirs.id, true);
    const there = social.addPhoto(s, U.A, theirs.id, { id: 'pa', ext: 'webp', width: 1, height: 1, bytes: 1 });
    const here = social.addPhoto(s, U.A, mine.id, { id: 'pm', ext: 'webp', width: 1, height: 1, bytes: 1 });
    social.setRatings(s, U.A, theirs.id, [{ participant: 'Persona A', score: 5, mine: true }]);
    social.setCollection(s, U.A, 'r1', 'favorite', true);
    social.putState(s, U.A, 'pantry', { have: ['limone'], assumeBase: true });

    expect(social.deleteAccount(s, U.A).sort()).toEqual([here.path, there.path].sort());
    expect(titles(s, U.B)).toEqual(['Di B']);
    const kept = social.listDiary(s, U.B)[0]!;
    expect(kept.photos).toEqual([]);
    expect(kept.ratings).toEqual([]);
    expect(kept.people).toEqual([]);
    expect(social.friendsOverview(s, U.B).friends).toEqual([]);
    expect(social.findPerson(s, U.B, 'persona.a')).toBeNull();
    expect(JSON.stringify(s)).not.toMatch(/u-a|a@example\.com/);
  });
});

describe('regalo', () => {
  it('chi riscatta riceve condiviso solo il ricordo del regalo, e l’amicizia; nient’altro', () => {
    const s = world();
    const first = social.saveDiaryEntry(s, U.A, entry({ customTitle: 'La #001' }));
    social.saveDiaryEntry(s, U.A, entry({ number: 2, customTitle: 'Solo di A' }));
    s.entries.find((e) => e.id === first.id)!.gift = true;
    expect(social.shareGift(s, U.A, U.B)).toBe(1);
    expect(titles(s, U.B)).toEqual(['La #001']);
    expect(social.listDiary(s, U.B)[0]!.mine).toBe(false);
    // Che il ricordo faccia parte del regalo lo sa solo chi l'ha scritto.
    expect(social.listDiary(s, U.B)[0]!.gift).toBeUndefined();
    expect(social.friendsOverview(s, U.B).friends.map((p) => p.username)).toEqual(['persona.a']);
    expect(social.listDiary(s, U.A).find((e) => e.id === first.id)?.gift).toBe(true);
  });
});

describe('dati di una versione precedente', () => {
  it('il vecchio diario comune diventa di chi aveva scritto ogni voce, o di chi viene indicato', () => {
    const old = [
      { id: 'e1', number: 1, customTitle: 'Vecchia', createdBy: U.B, ratings: [{ participant: 'Anna', score: 8 }], photos: [], participants: ['Anna'] },
      { id: 'e2', number: 2, customTitle: 'Senza autore', createdBy: 'sconosciuto', ratings: [], photos: [] },
      'non è una voce',
    ];
    const out = social.cleanEntries(old, new Set(Object.values(U)), U.A);
    expect(out.map((e) => [e.id, e.ownerId])).toEqual([
      ['e1', U.B],
      ['e2', U.A],
    ]);
    expect(out[0]!.people).toEqual([]);
    expect(out[0]!.ratings[0]).toMatchObject({ participant: 'Anna', score: 8 });
  });
});
