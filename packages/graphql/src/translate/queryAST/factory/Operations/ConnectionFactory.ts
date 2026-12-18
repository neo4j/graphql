/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import { isObject, isString } from "graphql-compose";
import type { ResolveTree } from "graphql-parse-resolve-info";
import { cursorToOffset } from "graphql-relay";
import { Integer } from "neo4j-driver";
import type { EntityAdapter } from "../../../../schema-model/entity/EntityAdapter";
import { InterfaceEntity } from "../../../../schema-model/entity/InterfaceEntity";
import { ConcreteEntityAdapter } from "../../../../schema-model/entity/model-adapters/ConcreteEntityAdapter";
import type { InterfaceEntityAdapter } from "../../../../schema-model/entity/model-adapters/InterfaceEntityAdapter";
import type { UnionEntityAdapter } from "../../../../schema-model/entity/model-adapters/UnionEntityAdapter";
import type { RelationshipAdapter } from "../../../../schema-model/relationship/model-adapters/RelationshipAdapter";
import type { ConnectionQueryArgs } from "../../../../types";
import type { Neo4jGraphQLTranslationContext } from "../../../../types/neo4j-graphql-translation-context";
import { deepMerge } from "../../../../utils/deep-merge";
import { checkEntityAuthentication } from "../../../authorization/check-authentication";
import { ConnectionAggregationField } from "../../ast/fields/ConnectionAggregationField";
import type { Field } from "../../ast/fields/Field";
import { ConnectionReadOperation } from "../../ast/operations/ConnectionReadOperation";
import { CompositeConnectionPartial } from "../../ast/operations/composite/CompositeConnectionPartial";
import { CompositeConnectionReadOperation } from "../../ast/operations/composite/CompositeConnectionReadOperation";
import type { EntitySelection } from "../../ast/selection/EntitySelection";
import { NodeSelection } from "../../ast/selection/NodeSelection";
import { RelationshipSelection } from "../../ast/selection/RelationshipSelection";
import { getConcreteEntities } from "../../utils/get-concrete-entities";
import { getEntityInterfaces } from "../../utils/get-entity-interfaces";
import { isInterfaceEntity } from "../../utils/is-interface-entity";
import { isRelationshipEntity } from "../../utils/is-relationship-entity";
import { isUnionEntity } from "../../utils/is-union-entity";
import type { QueryASTFactory } from "../QueryASTFactory";
import { findFieldsByNameInFieldsByTypeNameField } from "../parsers/find-fields-by-name-in-fields-by-type-name-field";
import { getFieldsByTypeName } from "../parsers/get-fields-by-type-name";
import { AggregateFactory } from "./AggregateFactory";
import { FulltextFactory } from "./FulltextFactory";
import { GroupByFactory } from "./GroupByFactory";

export class ConnectionFactory {
    private queryASTFactory: QueryASTFactory;
    private fulltextFactory: FulltextFactory;
    private aggregateFactory: AggregateFactory;
    private groupByFactory: GroupByFactory;

    constructor(queryASTFactory: QueryASTFactory) {
        this.queryASTFactory = queryASTFactory;
        this.fulltextFactory = new FulltextFactory(queryASTFactory);
        this.aggregateFactory = new AggregateFactory(queryASTFactory);
        this.groupByFactory = new GroupByFactory();
    }

    public createCompositeConnectionOperationAST({
        relationship,
        target,
        resolveTree,
        context,
    }: {
        relationship?: RelationshipAdapter;
        target: InterfaceEntityAdapter | UnionEntityAdapter;
        resolveTree: ResolveTree;
        context: Neo4jGraphQLTranslationContext;
    }): CompositeConnectionReadOperation {
        const resolveTreeWhere: Record<string, any> = this.queryASTFactory.operationsFactory.getWhereArgs(resolveTree);

        let nodeWhere: Record<string, any>;
        if (isInterfaceEntity(target)) {
            nodeWhere = isObject(resolveTreeWhere) ? resolveTreeWhere.node : {};
        } else {
            nodeWhere = resolveTreeWhere;
        }

        const concreteEntities = getConcreteEntities(target, nodeWhere);
        const concreteConnectionOperations = concreteEntities.map((concreteEntity: ConcreteEntityAdapter) => {
            let selection: EntitySelection;
            let resolveTreeEdgeFields: Record<string, ResolveTree>;

            if (relationship) {
                selection = new RelationshipSelection({
                    relationship,
                    targetOverride: concreteEntity,
                });
                resolveTreeEdgeFields = this.parseConnectionFields({
                    entityOrRel: relationship,
                    target: concreteEntity,
                    resolveTree,
                }).edges;
            } else {
                selection = new NodeSelection({
                    target: concreteEntity,
                });
                resolveTreeEdgeFields = this.parseConnectionFields({
                    entityOrRel: concreteEntity,
                    target: concreteEntity,
                    resolveTree,
                }).edges;
            }

            const connectionPartial = new CompositeConnectionPartial({
                relationship,
                target: concreteEntity,
                selection,
            });

            return this.hydrateConnectionOperationAST({
                relationship,
                target: concreteEntity,
                resolveTree,
                context,
                operation: connectionPartial,
                whereArgs: resolveTreeWhere,
                resolveTreeEdgeFields,
                partialOf: target,
            });
        });

        const compositeConnectionOp = new CompositeConnectionReadOperation(concreteConnectionOperations);

        // These sort fields will be duplicated on nested "CompositeConnectionPartial"

        this.hydrateConnectionOperationsASTWithSort({
            entityOrRel: relationship ?? target,
            resolveTree,
            operation: compositeConnectionOp,
            context,
        });

        if (isInterfaceEntity(target)) {
            let fields: Record<string, ResolveTree> | undefined;
            if (relationship) {
                fields = resolveTree.fieldsByTypeName[relationship.operations.connectionFieldTypename];
            } else {
                fields = resolveTree.fieldsByTypeName[target.operations.connectionFieldTypename];
            }

            if (fields) {
                const resolveTreeAggregate = findFieldsByNameInFieldsByTypeNameField(fields, "aggregate")[0];
                this.hydrateConnectionOperationWithAggregation({
                    target,
                    resolveTreeAggregate,
                    relationship,
                    context,
                    operation: compositeConnectionOp,
                    whereArgs: resolveTreeWhere, // Cascades the filters from connection down to the aggregation generation, to appply them to aggregation match
                });
            }
        }

        return compositeConnectionOp;
    }

    public createConnectionOperationAST({
        relationship,
        target,
        resolveTree,
        context,
    }: {
        relationship?: RelationshipAdapter;
        target: EntityAdapter;
        resolveTree: ResolveTree;
        context: Neo4jGraphQLTranslationContext;
    }): ConnectionReadOperation | CompositeConnectionReadOperation {
        if (!(target instanceof ConcreteEntityAdapter)) {
            return this.createCompositeConnectionOperationAST({
                relationship,
                target,
                resolveTree,
                context,
            });
        }
        const resolveTreeWhere: Record<string, any> = this.queryASTFactory.operationsFactory.getWhereArgs(resolveTree);
        checkEntityAuthentication({
            entity: target.entity,
            targetOperations: ["READ"],
            context,
        });

        let selection: EntitySelection;
        let resolveTreeEdgeFields: Record<string, ResolveTree>;
        let totalCountEdgeField: ResolveTree | undefined;
        let pageInfoEdgeField: ResolveTree | undefined;
        if (relationship) {
            selection = new RelationshipSelection({
                relationship,
            });
            const { edges, totalCount, pageInfo } = this.parseConnectionFields({
                entityOrRel: relationship,
                target,
                resolveTree,
            });
            resolveTreeEdgeFields = edges;
            totalCountEdgeField = totalCount;
            pageInfoEdgeField = pageInfo;
        } else {
            if (context.resolveTree.args.fulltext || context.resolveTree.args.phrase) {
                selection = this.fulltextFactory.getFulltextSelection(target, context);
            } else {
                selection = new NodeSelection({
                    target,
                });
            }
            const { edges, totalCount, pageInfo } = this.parseConnectionFields({
                entityOrRel: target,
                target,
                resolveTree,
            });
            resolveTreeEdgeFields = edges;
            totalCountEdgeField = totalCount;
            pageInfoEdgeField = pageInfo;
        }
        const operation = new ConnectionReadOperation({
            relationship,
            target,
            selection,
        });

        this.hydrateConnectionOperationAST({
            relationship,
            target: target,
            resolveTree,
            context,
            operation,
            whereArgs: resolveTreeWhere,
            resolveTreeEdgeFields,
        });

        const resolveTreeConnectionFields = this.parseConnectionResolveTree({
            entityOrRel: relationship ?? target,
            target,
            resolveTree,
        });

        const resolveTreeAggregate = findFieldsByNameInFieldsByTypeNameField(resolveTreeConnectionFields, "aggregate");

        this.hydrateConnectionOperationWithAggregation({
            target,
            resolveTreeAggregate: resolveTreeAggregate[0],
            relationship,
            context,
            operation,
            whereArgs: resolveTreeWhere, // Cascades the filters from connection down to the aggregation generation, to appply them to aggregation match
        });

        const resolveTreeGroupBy = findFieldsByNameInFieldsByTypeNameField(resolveTreeConnectionFields, "groupBy");
        const hasGroupByFields = resolveTreeGroupBy.length > 0;

        if (
            Object.keys(resolveTreeEdgeFields).length === 0 &&
            !totalCountEdgeField &&
            !pageInfoEdgeField &&
            !hasGroupByFields
        ) {
            operation.skipConnection = true;
        }

        if (resolveTreeGroupBy[0]) {
            this.hydrateConnectionOperationWithGroupBy({
                target,
                resolveTreeGroupBy: resolveTreeGroupBy[0],
                context,
                operation,
                resolveTree,
            });
        }

        return operation;
    }

    private hydrateConnectionOperationWithAggregation({
        target,
        resolveTreeAggregate,
        relationship,
        context,
        operation,
        whereArgs,
    }: {
        target: ConcreteEntityAdapter | InterfaceEntityAdapter;
        resolveTreeAggregate: ResolveTree | undefined;
        relationship: RelationshipAdapter | undefined;
        context: Neo4jGraphQLTranslationContext;
        operation: ConnectionReadOperation | CompositeConnectionReadOperation;
        whereArgs: Record<string, any>;
    }) {
        if (relationship) {
            const resolveTreeAggregateFields =
                resolveTreeAggregate?.fieldsByTypeName[relationship.operations.getAggregateFieldTypename()];

            if (resolveTreeAggregate && resolveTreeAggregateFields) {
                const aggregationOperation = this.aggregateFactory.createAggregationOperation({
                    entityOrRel: relationship ?? target,
                    resolveTree: resolveTreeAggregate,
                    context,
                    extraWhereArgs: whereArgs,
                });
                const aggregationField = new ConnectionAggregationField({
                    alias: resolveTreeAggregate.name, // Alias is hanlded by graphql on top level
                    nodeAlias: "node",
                    operation: aggregationOperation,
                });

                operation.setAggregationField(aggregationField);
            }
        } else {
            const resolveTreeAggregateFields =
                resolveTreeAggregate?.fieldsByTypeName[target.operations.aggregateTypeNames.connection];

            if (resolveTreeAggregate && resolveTreeAggregateFields) {
                const aggregationOperation = this.aggregateFactory.createAggregationOperation({
                    entityOrRel: relationship ?? target,
                    resolveTree: resolveTreeAggregate,
                    context,
                    extraWhereArgs: whereArgs,
                });

                const aggregationField = new ConnectionAggregationField({
                    alias: resolveTreeAggregate.name, // Alias is hanlded by graphql on top level
                    nodeAlias: "node",
                    operation: aggregationOperation,
                });

                operation.setAggregationField(aggregationField);
            }
        }
    }

    private hydrateConnectionOperationsASTWithSort<
        T extends ConnectionReadOperation | CompositeConnectionReadOperation,
    >({
        entityOrRel,
        resolveTree,
        operation,
        context,
    }: {
        entityOrRel: EntityAdapter | RelationshipAdapter;
        resolveTree: ResolveTree;
        operation: T;
        context: Neo4jGraphQLTranslationContext;
    }): T {
        let options: Pick<ConnectionQueryArgs, "first" | "after" | "sort"> | undefined;
        const target = isRelationshipEntity(entityOrRel) ? entityOrRel.target : entityOrRel;
        if (!isUnionEntity(target)) {
            options = this.getConnectionOptions(target, resolveTree.args);
        } else {
            options = resolveTree.args;
        }
        const first = options?.first;
        const sort = options?.sort;

        const afterArg = options?.after;
        const offset = isString(afterArg) ? cursorToOffset(afterArg) + 1 : undefined;

        if (first || offset) {
            const pagination = this.queryASTFactory.sortAndPaginationFactory.createPagination({
                limit: first,
                offset,
            });
            if (pagination) {
                operation.addPagination(pagination);
            }
        }

        if (sort) {
            sort.forEach((options) => {
                const sort = this.queryASTFactory.sortAndPaginationFactory.createConnectionSortFields(
                    options,
                    entityOrRel,
                    context
                );
                operation.addSort(sort);
            });
        }

        return operation;
    }

    private hydrateConnectionOperationWithGroupBy({
        target,
        resolveTreeGroupBy,
        context,
        operation,
        resolveTree,
    }: {
        target: ConcreteEntityAdapter;
        resolveTreeGroupBy: ResolveTree;
        context: Neo4jGraphQLTranslationContext;
        operation: ConnectionReadOperation;
        resolveTree: ResolveTree;
    }): void {
        const groupBy = this.groupByFactory.createGroupByField({
            resolveTree: resolveTreeGroupBy,
            entity: target,
        });

        const groupByFields =
            resolveTreeGroupBy.fieldsByTypeName[target.operations.getConnectionGroupByTypename()] ?? {};
        const edgesResolveTree = findFieldsByNameInFieldsByTypeNameField(groupByFields, "edges")[0];
        if (edgesResolveTree) {
            const edgeFieldsByTypeName =
                edgesResolveTree.fieldsByTypeName?.[target.operations.getConnectionGroupByEdgeTypename()] ?? {};
            const nodeResolveTree = findFieldsByNameInFieldsByTypeNameField(edgeFieldsByTypeName, "node")[0];
            if (nodeResolveTree) {
                const resolveTreeNodeFieldsTypesNames = [
                    target.name,
                    ...target.compositeEntities.filter((e) => e instanceof InterfaceEntity).map((e) => e.name),
                ];

                const resolveTreeNodeFields = getFieldsByTypeName(nodeResolveTree, resolveTreeNodeFieldsTypesNames);

                const nodeFields = this.queryASTFactory.fieldFactory.createFields(
                    target,
                    resolveTreeNodeFields,
                    context
                );
                groupBy.setNodeFields(nodeFields);

                const authFilters = this.queryASTFactory.authorizationFactory.getAuthFilters({
                    entity: target,
                    operations: ["READ"],
                    attributes: this.queryASTFactory.operationsFactory.getSelectedAttributes(
                        target,
                        resolveTreeNodeFields
                    ),
                    context,
                    skipEntityAuth: true,
                });
                operation.addAuthFilters(...authFilters);
            }
        }
        const valuesResolveTree = findFieldsByNameInFieldsByTypeNameField(groupByFields, "values")[0];
        if (valuesResolveTree) {
            const resolveTreeNodeFields = getFieldsByTypeName(
                valuesResolveTree,
                target.operations.getConnectionGroupByValuesTypename()
            );

            const valuesFields = this.queryASTFactory.fieldFactory.createFields(target, resolveTreeNodeFields, context);

            groupBy.setValuesFields(valuesFields);

            const attributes = this.queryASTFactory.operationsFactory.getSelectedAttributes(
                target,
                resolveTreeNodeFields
            );
            const authFilters = this.queryASTFactory.authorizationFactory.getAuthFilters({
                entity: target,
                operations: ["READ"],
                attributes,
                context,
                skipEntityAuth: true,
            });
            operation.addAuthFilters(...authFilters);
        }
        const resolveTreeAggregate = findFieldsByNameInFieldsByTypeNameField(groupByFields, "aggregate")[0];
        if (resolveTreeAggregate) {
            const aggregationOperation = this.aggregateFactory.createAggregationOperation({
                entityOrRel: target,
                resolveTree: resolveTreeAggregate,
                context,
                groupByMode: true,
            });

            const aggregationField = new ConnectionAggregationField({
                alias: resolveTreeAggregate.name, // Alias is handled by graphql on top level
                nodeAlias: "node",
                operation: aggregationOperation,
            });

            groupBy.setAggregationField(aggregationField);

            const resolveTreeAggregateFields =
                resolveTreeAggregate?.fieldsByTypeName[target.operations.aggregateTypeNames.connection]?.node
                    ?.fieldsByTypeName[target.operations.aggregateTypeNames.node];

            if (resolveTreeAggregateFields) {
                const authFilters = this.queryASTFactory.authorizationFactory.getAuthFilters({
                    entity: target,
                    operations: ["READ"],
                    attributes: this.queryASTFactory.operationsFactory.getSelectedAttributes(
                        target,
                        resolveTreeAggregateFields
                    ),
                    context,
                    skipEntityAuth: true,
                });
                operation.addAuthFilters(...authFilters);
            }
        }

        const options: Pick<ConnectionQueryArgs, "first" | "after" | "sort"> | undefined = resolveTree.args;

        const first = options?.first;
        const sort = options?.sort;

        const afterArg = options?.after;
        const offset = isString(afterArg) ? cursorToOffset(afterArg) + 1 : undefined;

        if (first || offset) {
            const pagination = this.queryASTFactory.sortAndPaginationFactory.createPagination({
                limit: first,
                offset,
            });
            if (pagination) {
                groupBy.addPagination(pagination);
            }
        }

        if (sort) {
            sort.forEach((options) => {
                const sort = this.queryASTFactory.sortAndPaginationFactory.createConnectionSortFields(
                    options,
                    target,
                    context
                );
                groupBy.addSort(sort);
            });
        }

        operation.setGroupByFields([groupBy]);
    }

    // The current top-level Connection API is inconsistent with the rest of the API making the parsing more complex than it should be.
    // This function temporary adjust some inconsistencies waiting for the new API.
    // TODO: Remove it when the new API is ready.
    public normalizeResolveTreeForTopLevelConnection(resolveTree: ResolveTree): ResolveTree {
        const topLevelConnectionResolveTree = Object.assign({}, resolveTree);
        // Move the sort arguments inside a "node" object.
        if (topLevelConnectionResolveTree.args.sort) {
            topLevelConnectionResolveTree.args.sort = (resolveTree.args.sort as any[]).map((sortField) => {
                return { node: sortField };
            });
        }
        // move the where arguments inside a "node" object.
        if (topLevelConnectionResolveTree.args.where) {
            topLevelConnectionResolveTree.args.where = { node: resolveTree.args.where };
        }
        return topLevelConnectionResolveTree;
    }

    public splitConnectionFields(rawFields: Record<string, ResolveTree>): {
        node: ResolveTree | undefined;
        edge: ResolveTree | undefined;
        fields: Record<string, ResolveTree>;
    } {
        let nodeField: ResolveTree | undefined;
        let edgeField: ResolveTree | undefined;

        const fields: Record<string, ResolveTree> = {};
        Object.entries(rawFields).forEach(([key, field]) => {
            if (field.name === "node") {
                nodeField = field;
            } else if (field.name === "edge") {
                edgeField = field;
            } else {
                fields[key] = field;
            }
        });

        const result = {
            node: nodeField,
            edge: edgeField,
            fields,
        };
        return result;
    }

    private getConnectionOptions(
        entity: ConcreteEntityAdapter | InterfaceEntityAdapter,
        args: Record<string, any>
    ): Pick<ConnectionQueryArgs, "first" | "after" | "sort"> | undefined {
        const limitDirective = entity.annotations.limit;

        let limit: Integer | number | undefined = args?.first ?? limitDirective?.default ?? limitDirective?.max;
        if (limit instanceof Integer) {
            limit = limit.toNumber();
        }
        const maxLimit = limitDirective?.max;
        if (limit !== undefined && maxLimit !== undefined) {
            limit = Math.min(limit, maxLimit);
        }

        if (limit === undefined && args.after === undefined && args.sort === undefined) return undefined;

        return {
            first: limit,
            after: args.after,
            sort: args.sort,
        };
    }

    public hydrateConnectionOperationAST<T extends ConnectionReadOperation>({
        relationship,
        target,
        resolveTree,
        context,
        operation,
        whereArgs,
        resolveTreeEdgeFields,
        partialOf,
    }: {
        relationship?: RelationshipAdapter;
        target: ConcreteEntityAdapter;
        resolveTree: ResolveTree;
        context: Neo4jGraphQLTranslationContext;
        operation: T;
        whereArgs: Record<string, any>;
        resolveTreeEdgeFields: Record<string, ResolveTree>;
        partialOf?: InterfaceEntityAdapter | UnionEntityAdapter;
    }): T {
        const entityOrRel = relationship ?? target;

        const nodeFieldsRaw = findFieldsByNameInFieldsByTypeNameField(resolveTreeEdgeFields, "node");
        const propertiesFieldsRaw = findFieldsByNameInFieldsByTypeNameField(resolveTreeEdgeFields, "properties");

        const { totalCount, pageInfo } = this.parseConnectionFields({
            entityOrRel,
            target,
            resolveTree,
        });

        operation.setHasTotalCount(Boolean(totalCount || pageInfo));
        operation.setNodeFieldsRequested(nodeFieldsRaw.length > 0);

        // This is an edge-case where the client requests only the cursor field on the edge
        const selectedEdgeCursor = findFieldsByNameInFieldsByTypeNameField(resolveTreeEdgeFields, "cursor").length > 0;

        // If the client requested pageInfo or edge cursor, the operation needs to project edges so page cursors can be computed. Otherwise, avoid projecting edges.
        if (pageInfo || selectedEdgeCursor) {
            operation.setNeedsPageInfo(true);
        }

        this.hydrateConnectionOperationsASTWithSort({
            entityOrRel,
            resolveTree,
            operation,
            context,
        });
        const isTopLevel = !relationship;

        const resolveTreeNodeFieldsTypesNames = [
            target.name,
            ...target.compositeEntities.filter((e) => e instanceof InterfaceEntity).map((e) => e.name),
        ];
        if (!isTopLevel) {
            resolveTreeNodeFieldsTypesNames.push(relationship.target.name);
        }

        const resolveTreeNodeFields = getFieldsByTypeName(nodeFieldsRaw, resolveTreeNodeFieldsTypesNames);
        const nodeFields = this.queryASTFactory.fieldFactory.createFields(target, resolveTreeNodeFields, context);

        let edgeFields: Field[] = [];
        if (!isTopLevel && relationship.propertiesTypeName) {
            const resolveTreePropertiesFields = getFieldsByTypeName(propertiesFieldsRaw, [
                relationship.propertiesTypeName,
            ]);
            edgeFields = this.queryASTFactory.fieldFactory.createFields(
                relationship,
                resolveTreePropertiesFields,
                context
            );
        }

        const authFilters = this.queryASTFactory.authorizationFactory.getAuthFilters({
            entity: target,
            operations: ["READ"],
            attributes: this.queryASTFactory.operationsFactory.getSelectedAttributes(target, resolveTreeNodeFields),
            context,
        });
        const filters = this.queryASTFactory.filterFactory.createConnectionPredicates({
            rel: relationship,
            entity: target,
            where: whereArgs,
            partialOf,
        });

        operation.setNodeFields(nodeFields);
        operation.setEdgeFields(edgeFields);
        operation.addFilters(...filters);
        operation.addAuthFilters(...authFilters);

        return operation;
    }

    private parseConnectionFields({
        target,
        resolveTree,
        entityOrRel,
    }: {
        entityOrRel: RelationshipAdapter | ConcreteEntityAdapter;
        target: ConcreteEntityAdapter;
        resolveTree: ResolveTree;
    }): { edges: Record<string, ResolveTree>; totalCount?: ResolveTree; pageInfo?: ResolveTree } {
        const resolveTreeConnectionFields = this.parseConnectionResolveTree({
            entityOrRel,
            target,
            resolveTree,
        });

        const entityInterfaces = getEntityInterfaces(target);
        const edgeFieldsRaw = findFieldsByNameInFieldsByTypeNameField(resolveTreeConnectionFields, "edges");
        const totalCountFieldRaw = findFieldsByNameInFieldsByTypeNameField(resolveTreeConnectionFields, "totalCount");
        const pageInfoFieldRaw = findFieldsByNameInFieldsByTypeNameField(resolveTreeConnectionFields, "pageInfo");
        const interfacesEdgeFields = entityInterfaces.map((interfaceAdapter) => {
            return getFieldsByTypeName(edgeFieldsRaw, `${interfaceAdapter.name}Edge`);
        });

        const concreteEdgeFields = getFieldsByTypeName(edgeFieldsRaw, entityOrRel.operations.relationshipFieldTypename);

        return {
            edges: deepMerge([...interfacesEdgeFields, concreteEdgeFields]),
            totalCount: totalCountFieldRaw[0],
            pageInfo: pageInfoFieldRaw[0],
        };
    }

    private parseConnectionResolveTree({
        target,
        resolveTree,
        entityOrRel,
    }: {
        entityOrRel: RelationshipAdapter | ConcreteEntityAdapter;
        target: ConcreteEntityAdapter;
        resolveTree: ResolveTree;
    }): Record<string, ResolveTree> {
        // Get interfaces of the entity
        const entityInterfaces = getEntityInterfaces(target);

        const interfacesFields = entityInterfaces.map((interfaceAdapter) => {
            return resolveTree.fieldsByTypeName[interfaceAdapter.operations.connectionFieldTypename] ?? {};
        });

        const concreteProjectionFields = {
            ...(resolveTree.fieldsByTypeName[entityOrRel.operations.connectionFieldTypename] ??
                resolveTree.fieldsByTypeName[
                    (entityOrRel as ConcreteEntityAdapter).operations.vectorTypeNames.connection
                ]),
        };

        return deepMerge([...interfacesFields, concreteProjectionFields]);
    }
}
