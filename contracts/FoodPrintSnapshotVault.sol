// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IFoodPrintHashRegistry {
    function getHash(bytes32 recordId) external view returns (bytes32);
}

/// @notice Holds one encrypted snapshot per FoodPrint record whose hash is already
/// confirmed on the registry. The blob is emitted in a log (cheap, readable later);
/// only the block it was sealed in is kept in storage so readers can fetch the log
/// without scanning the whole chain.
contract FoodPrintSnapshotVault {
    error NotOwner();
    error NotWriter();
    error InvalidWriter();
    error InvalidRecordId();
    error InvalidRegistry();
    error EmptySnapshot();
    error SnapshotTooLarge(uint256 length);
    error RecordNotAnchored(bytes32 recordId);
    error AlreadySealed(bytes32 recordId);

    event WriterUpdated(address indexed writer, bool allowed);
    event SnapshotSealed(bytes32 indexed recordId, bytes blob);

    uint256 public constant MAX_BLOB_LENGTH = 24_576;

    address public immutable owner;
    IFoodPrintHashRegistry public immutable registry;
    mapping(address => bool) public writers;
    mapping(bytes32 => uint256) public sealedBlock;

    constructor(address registry_) {
        if (registry_ == address(0)) revert InvalidRegistry();
        owner = msg.sender;
        registry = IFoodPrintHashRegistry(registry_);
        writers[msg.sender] = true;
        emit WriterUpdated(msg.sender, true);
    }

    function setWriter(address writer, bool allowed) external {
        if (msg.sender != owner) revert NotOwner();
        if (writer == address(0)) revert InvalidWriter();

        writers[writer] = allowed;
        emit WriterUpdated(writer, allowed);
    }

    function seal(bytes32 recordId, bytes calldata blob) external {
        if (!writers[msg.sender]) revert NotWriter();
        if (recordId == bytes32(0)) revert InvalidRecordId();
        if (blob.length == 0) revert EmptySnapshot();
        if (blob.length > MAX_BLOB_LENGTH) revert SnapshotTooLarge(blob.length);
        if (sealedBlock[recordId] != 0) revert AlreadySealed(recordId);
        try registry.getHash(recordId) returns (bytes32) {} catch {
            revert RecordNotAnchored(recordId);
        }

        sealedBlock[recordId] = block.number;
        emit SnapshotSealed(recordId, blob);
    }
}
