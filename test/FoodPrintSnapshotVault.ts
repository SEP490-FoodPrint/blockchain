import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

const { ethers } = await network.create();
const recordId = ethers.id("foodprint:proof:1");
const dataHash = ethers.id("sample data");
const blob = ethers.hexlify(ethers.toUtf8Bytes("sealed-bytes"));

async function deploy() {
  const [owner, writer, reader] = await ethers.getSigners();
  const registry = await ethers.deployContract("FoodPrintHashRegistry");
  await registry.waitForDeployment();
  const vault = await ethers.deployContract("FoodPrintSnapshotVault", [await registry.getAddress()]);
  await vault.waitForDeployment();
  const address = await vault.getAddress();

  return {
    registry,
    vault,
    owner,
    writer,
    asWriter: new ethers.Contract(address, vault.interface, writer),
    asReader: new ethers.Contract(address, vault.interface, reader),
  };
}

describe("FoodPrintSnapshotVault", function () {
  it("seals a snapshot of an anchored record once and records the block", async function () {
    const { registry, vault, asReader } = await deploy();
    await (await registry.confirmHash(recordId, dataHash)).wait();

    assert.equal(await vault.sealedBlock(recordId), 0n);
    const receipt = await (await vault.seal(recordId, blob)).wait();
    assert.ok(receipt);
    const event = vault.interface.parseLog(receipt.logs[0]);
    assert.equal(event?.name, "SnapshotSealed");
    assert.deepEqual(Array.from(event.args), [recordId, blob]);
    assert.equal(await asReader.sealedBlock(recordId), BigInt(receipt.blockNumber));

    const logs = await vault.queryFilter(vault.filters.SnapshotSealed(recordId), receipt.blockNumber, receipt.blockNumber);
    assert.equal(logs.length, 1);
  });

  it("rejects a second seal of the same record", async function () {
    const { registry, vault } = await deploy();
    await (await registry.confirmHash(recordId, dataHash)).wait();
    await (await vault.seal(recordId, blob)).wait();

    await assert.rejects(vault.seal(recordId, "0x01"), /AlreadySealed/);
  });

  it("rejects a record that has no hash on the registry", async function () {
    const { vault } = await deploy();

    await assert.rejects(vault.seal(recordId, blob), /RecordNotAnchored/);
  });

  it("rejects an empty or oversized blob and a zero record id", async function () {
    const { registry, vault } = await deploy();
    await (await registry.confirmHash(recordId, dataHash)).wait();

    await assert.rejects(vault.seal(recordId, "0x"), /EmptySnapshot/);
    await assert.rejects(vault.seal(recordId, new Uint8Array(24_577)), /SnapshotTooLarge/);
    await assert.rejects(vault.seal(ethers.ZeroHash, blob), /InvalidRecordId/);
  });

  it("only lets writers seal and only the owner grant writing", async function () {
    const { registry, vault, writer, asWriter } = await deploy();
    await (await registry.confirmHash(recordId, dataHash)).wait();

    await assert.rejects(asWriter.seal(recordId, blob), /NotWriter/);
    await assert.rejects(asWriter.setWriter(writer.address, true), /NotOwner/);
    await (await vault.setWriter(writer.address, true)).wait();
    await (await asWriter.seal(recordId, blob)).wait();
    assert.notEqual(await vault.sealedBlock(recordId), 0n);
  });

  it("refuses a zero registry address", async function () {
    await assert.rejects(ethers.deployContract("FoodPrintSnapshotVault", [ethers.ZeroAddress]), /InvalidRegistry/);
  });
});
