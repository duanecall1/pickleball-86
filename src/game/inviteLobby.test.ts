import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  claimLobbySeat,
  createMatchLobby,
  fillRemainingLobbySeatsWithBots,
} from './inviteLobby';

describe("Pickleball '86 — Invite Contract & 4-Seat Lobby", () => {
  it('enforces +-0.5 rating filters when claiming an open seat', () => {
    const lobby = createMatchLobby({
      inviteCode: 'COURT86',
      hostId: 'host-1',
      hostRating: 3.2,
      format: '1V1',
      ratingFilter: 'WITHIN_0_5',
    });

    const tooFar = claimLobbySeat(lobby, 2, 'guest-far', 4.0);
    assert.equal(tooFar.ok, false);

    const eligible = claimLobbySeat(lobby, 2, 'guest-ok', 3.5);
    assert.equal(eligible.ok, true);
    assert.equal(eligible.lobby.seats[2].occupantId, 'guest-ok');
  });

  it('fills empty active seats in 2v2 with AI bots and marks lobby ready to start', () => {
    const lobby = createMatchLobby({
      inviteCode: 'DUBS86',
      hostId: 'host-1',
      hostRating: 3.5,
      format: '2V2',
    });

    const filled = fillRemainingLobbySeatsWithBots(lobby);
    assert.equal(filled.status, 'READY_TO_START');
    assert.equal(filled.seats[1].isBot, true);
    assert.equal(filled.seats[2].isBot, true);
    assert.equal(filled.seats[3].isBot, true);
    assert.equal(filled.seats[0].isBot, false);
  });
});
